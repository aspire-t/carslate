import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadDataset, loadReviewDataset, type Dataset, type ReviewDataset } from '@carcompare/data';
import { runAgentTurn } from './agent.js';
import { loadSettings } from './config.js';
import { createOpenAIClient } from './model.js';
import type { AgentEvent, ModelClient } from './types.js';

export interface CreateAssistantServerOptions {
  env?: NodeJS.ProcessEnv;
  dataset?: Dataset;
  reviews?: ReviewDataset;
  modelClient?: ModelClient;
  fetchImpl?: typeof fetch;
}

const DEFAULT_WEB_DIST = fileURLToPath(new URL('../../../packages/web/dist/', import.meta.url));

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

function readBody(
  req: http.IncomingMessage,
  limit: number
): Promise<{ ok: true; text: string } | { ok: false; tooLarge: true }> {
  return new Promise((resolvePromise, reject) => {
    let total = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (
      value: { ok: true; text: string } | { ok: false; tooLarge: true }
    ) => {
      if (settled) return;
      settled = true;
      resolvePromise(value);
    };

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (tooLarge) return;
      if (total > limit) {
        tooLarge = true;
        chunks.length = 0;
        finish({ ok: false, tooLarge: true });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      finish({ ok: true, text: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', (err) => {
      if (!settled) reject(err);
    });
  });
}

interface ChatRequest {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function parseChatRequest(raw: string, maxMessages: number, maxMessageChars: number): ChatRequest | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const messages = (data as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > maxMessages) {
    return null;
  }
  const clean: ChatRequest['messages'] = [];
  for (const message of messages) {
    if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;
    const role = (message as { role?: unknown }).role;
    const content = (message as { content?: unknown }).content;
    if (role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || content.length > maxMessageChars) return null;
    clean.push({ role, content });
  }
  return { messages: clean };
}

export function createAssistantServer(opts: CreateAssistantServerOptions = {}): http.Server {
  const env = opts.env ?? process.env;
  const settings = loadSettings(env);
  const dataset = opts.dataset ?? loadDataset();
  const reviews = opts.reviews ?? loadReviewDataset();
  const configured = settings.llm !== null || opts.modelClient !== undefined;
  const modelClient: ModelClient | null =
    opts.modelClient ??
    (settings.llm ? createOpenAIClient(settings.llm, opts.fetchImpl ?? fetch) : null);
  const webDist = env.WEB_DIST?.trim()
    ? resolve(env.WEB_DIST)
    : DEFAULT_WEB_DIST;
  const siteUrl = (env.SITE_URL || 'https://carcompare.example').replace(/\/$/, '');

  const windows = new Map<string, { start: number; count: number }>();

  function isRateLimited(ip: string): boolean {
    const now = Date.now();
    for (const [key, entry] of windows) {
      if (now - entry.start >= 60_000) windows.delete(key);
    }
    let entry = windows.get(ip);
    if (!entry || now - entry.start >= 60_000) {
      entry = { start: now, count: 0 };
      windows.set(ip, entry);
    }
    entry.count++;
    return entry.count > settings.rateLimitPerMinute;
  }

  function clientIp(req: http.IncomingMessage): string {
    if (settings.trustProxy) {
      const forwarded = req.headers['x-forwarded-for'];
      const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
      const candidate = first?.split(',')[0]?.trim();
      if (candidate) return candidate;
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  function applyCors(res: http.ServerResponse): void {
    if (!settings.allowedOrigin) return;
    res.setHeader('Access-Control-Allow-Origin', settings.allowedOrigin);
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }

  async function handleChat(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const body = await readBody(req, settings.maxBodyBytes);
    if (!body.ok) {
      sendJson(res, 413, { error: 'payload_too_large' });
      return;
    }
    const parsed = parseChatRequest(body.text, settings.maxMessages, settings.maxMessageChars);
    if (!parsed) {
      sendJson(res, 400, { error: 'invalid_request' });
      return;
    }
    if (!configured || !modelClient) {
      sendJson(res, 503, { error: 'assistant_not_configured' });
      return;
    }
    if (isRateLimited(clientIp(req))) {
      sendJson(res, 429, { error: 'rate_limited' });
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const writeEvent = (event: AgentEvent) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const controller = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on('close', onClose);

    try {
      await new Promise<void>((resolvePromise, rejectPromise) => {
        let settled = false;
        const settle = (err?: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          controller.signal.removeEventListener('abort', onAbort);
          if (err) rejectPromise(err);
          else resolvePromise();
        };
        const onAbort = () => settle(new Error('request_timeout'));
        const timer = setTimeout(() => controller.abort(), settings.requestTimeoutMs);
        controller.signal.addEventListener('abort', onAbort, { once: true });

        runAgentTurn({
          messages: parsed.messages,
          client: modelClient,
          ctx: { dataset, reviews, siteUrl },
          maxToolRounds: settings.maxToolRounds,
          signal: controller.signal,
          onEvent: writeEvent,
        }).then(
          () => settle(),
          (err) => settle(err)
        );
      });
    } catch {
      writeEvent({ type: 'error', message: '助手暂时出错，请稍后重试' });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  function handleStatic(req: http.IncomingMessage, res: http.ServerResponse, rawUrl: string): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    const rawPath = rawUrl.split('?')[0] ?? '/';
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    if (decoded.includes('\0') || decoded.split(/[\\/]/).includes('..') || !decoded.startsWith('/')) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    if (!existsSync(webDist) || !statSync(webDist).isDirectory()) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const root = resolve(webDist);
    const filePath = resolve(root, relative);
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    let isFile = false;
    try {
      isFile = statSync(filePath).isFile();
    } catch {
      isFile = false;
    }
    if (!isFile) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    const content = readFileSync(filePath);
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Content-Length', String(content.length));
    if (req.method === 'HEAD') res.end();
    else res.end(content);
  }

  return http.createServer((req, res) => {
    applyCors(res);
    const rawUrl = req.url ?? '/';

    if (req.method === 'OPTIONS' && settings.allowedOrigin) {
      res.statusCode = 204;
      res.end();
      return;
    }

    const rawPath = rawUrl.split('?')[0] ?? '/';
    if (rawPath === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendJson(res, 200, { status: 'ok', configured });
      return;
    }
    if (rawPath === '/api/chat' && req.method === 'POST') {
      handleChat(req, res).catch(() => {
        if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
        else if (!res.writableEnded) res.end();
      });
      return;
    }
    if (rawPath === '/api' || rawPath.startsWith('/api/')) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      handleStatic(req, res, rawUrl);
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  });
}

async function main(): Promise<void> {
  const server = createAssistantServer();
  const port = Number(process.env.PORT) || 8787;
  server.listen(port, () => {
    console.log(`[carcompare-assistant] listening on http://localhost:${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[carcompare-assistant] fatal:', err);
    process.exit(1);
  });
}
