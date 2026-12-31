import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssistantServer } from '../packages/assistant/src/server';
import type { ModelClient } from '../packages/assistant/src/types';

async function startServer(opts: Parameters<typeof createAssistantServer>[0] = {}) {
  const server = createAssistantServer(opts);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const close = async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  };
  return { server, baseUrl, close };
}

function rawRequest(baseUrl: string, path: string, method = 'GET') {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const url = new URL(baseUrl);
      const req = http.request(
        {
          hostname: url.hostname,
          port: Number(url.port),
          path,
          method,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8'),
            })
          );
        }
      );
      req.on('error', reject);
      req.end();
    }
  );
}

test('助手服务：缺模型配置时 health 报未启用、chat 返回 503', async () => {
  const { baseUrl, close } = await startServer({ env: {} });
  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', configured: false });

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'assistant_not_configured' });
  } finally {
    await close();
  }
});

test('助手服务：SSE 返回事件并可带注入模型工具调用', async () => {
  const scripted = [
    {
      content: null,
      toolCalls: [
        {
          id: 't1',
          type: 'function' as const,
          function: { name: 'search_cars', arguments: '{"query":"小米"}' },
        },
      ],
    },
    { content: '查到小米车系配置，请查看参数差异。', toolCalls: [] },
  ];
  const modelClient: ModelClient = {
    async complete() {
      return scripted.shift()!;
    },
  };
  const { baseUrl, close } = await startServer({
    env: { LLM_BASE_URL: 'https://api.example/v1', LLM_API_KEY: 'secret', LLM_MODEL: 'm' },
    modelClient,
  });
  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.deepEqual(await health.json(), { status: 'ok', configured: true });

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '帮我看看小米' }] }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    const text = await res.text();
    assert.ok(text.includes('"type":"status"'));
    assert.ok(text.includes('"type":"delta"'));
    assert.ok(text.includes('"type":"done"'));
    assert.ok(text.includes('查到小米车系配置'));
    const events = text
      .split('\n\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)));
    assert.deepEqual(
      events.map((e) => e.type),
      ['status', 'delta', 'done']
    );
  } finally {
    await close();
  }
});

test('助手服务：非法请求 400、超长 body 413、超频 429', async () => {
  const modelClient: ModelClient = {
    async complete() {
      return { content: '好的', toolCalls: [] };
    },
  };
  const { baseUrl, close } = await startServer({
    env: {
      MAX_BODY_BYTES: '120',
      MAX_MESSAGES: '2',
      MAX_MESSAGE_CHARS: '10',
      RATE_LIMIT_PER_MINUTE: '1',
    },
    modelClient,
  });
  try {
    const tooLarge = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'x'.repeat(300) }] }),
    });
    assert.equal(tooLarge.status, 413);
    assert.deepEqual(await tooLarge.json(), { error: 'payload_too_large' });

    const invalidJson = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{broken',
    });
    assert.equal(invalidJson.status, 400);
    assert.deepEqual(await invalidJson.json(), { error: 'invalid_request' });

    for (const messages of [
      [],
      [{ role: 'system', content: 'hi' }],
      [{ role: 'user', content: '12345678901' }],
      [
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'user', content: 'c' },
      ],
      [{ role: 'user', content: 123 }],
    ]) {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages }),
      });
      assert.equal(res.status, 400, `应拒绝 messages: ${JSON.stringify(messages)}`);
      assert.deepEqual(await res.json(), { error: 'invalid_request' });
    }

    const ok = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    assert.equal(ok.status, 200);
    await ok.text();

    const limited = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { error: 'rate_limited' });
  } finally {
    await close();
  }
});

test('助手服务：ALLOWED_ORIGIN 开启 CORS，OPTIONS 返回 204', async () => {
  const { baseUrl, close } = await startServer({
    env: { ALLOWED_ORIGIN: 'https://car.example' },
  });
  try {
    const preflight = await fetch(`${baseUrl}/api/chat`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://car.example');
    assert.equal(preflight.headers.get('access-control-allow-headers'), 'content-type');
    assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');

    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.headers.get('access-control-allow-origin'), 'https://car.example');
  } finally {
    await close();
  }
});

test('助手服务：静态文件从 WEB_DIST 提供且拒绝路径穿越', async () => {
  const root = mkdtempSync(join(tmpdir(), 'carcompare-assistant-web-'));
  const dist = join(root, 'dist');
  mkdirSync(dist);
  writeFileSync(join(dist, 'index.html'), '<!doctype html><h1>车参助手</h1>');
  writeFileSync(join(dist, 'app.js'), 'console.log("ok")');
  writeFileSync(join(root, 'secret.txt'), 'TOP-SECRET');

  const { baseUrl, close } = await startServer({ env: { WEB_DIST: dist } });
  try {
    const index = await fetch(`${baseUrl}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type') ?? '', /^text\/html/);
    assert.ok((await index.text()).includes('车参助手'));

    const js = await fetch(`${baseUrl}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') ?? '', /javascript/);
    assert.equal(await js.text(), 'console.log("ok")');

    const traversal = await rawRequest(baseUrl, '/../secret.txt');
    assert.ok([400, 404].includes(traversal.status));
    assert.equal(traversal.body.includes('TOP-SECRET'), false);

    const encodedTraversal = await rawRequest(baseUrl, '/%2e%2e/secret.txt');
    assert.ok([400, 404].includes(encodedTraversal.status));
    assert.equal(encodedTraversal.body.includes('TOP-SECRET'), false);

    const missing = await fetch(`${baseUrl}/api/nope`);
    assert.equal(missing.status, 404);
  } finally {
    await close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('助手服务：模型错误与超时返回通用错误、不泄露内部信息', async () => {
  const failing: ModelClient = {
    async complete() {
      throw new Error('upstream secret detail');
    },
  };
  const { baseUrl, close } = await startServer({ env: {}, modelClient: failing });
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('助手暂时出错，请稍后重试'));
    assert.equal(text.includes('upstream secret detail'), false);
  } finally {
    await close();
  }

  const hanging: ModelClient = {
    complete(_messages, _tools, signal) {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });
    },
  };
  const timeoutServer = await startServer({
    env: { REQUEST_TIMEOUT_MS: '30' },
    modelClient: hanging,
  });
  try {
    const res = await fetch(`${timeoutServer.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '你好' }] }),
    });
    const text = await res.text();
    assert.ok(text.includes('助手暂时出错，请稍后重试'));
  } finally {
    await timeoutServer.close();
  }
});
