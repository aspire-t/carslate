import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assistantHealthUrl,
  renderAssistantPageBody,
} from '../packages/web/src/assistant-page';
import {
  buildRequestMessages,
  errorMessage,
  parseSseBuffer,
  parseSseChunk,
  parseStoredMessages,
  type ChatMessage,
} from '../packages/web/client/assistant-core';

const execFileAsync = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('assistantHealthUrl 从 chat 地址推导 health 地址', () => {
  assert.equal(assistantHealthUrl('/api/chat'), '/api/health');
  assert.equal(assistantHealthUrl('https://a.com/api/chat'), 'https://a.com/api/health');
  assert.equal(assistantHealthUrl('https://a.com/custom/chat?x=1'), 'https://a.com/api/health');
  assert.equal(assistantHealthUrl('/custom/chat'), '/api/health');
});

test('renderAssistantPageBody 含配置属性、免责声明、快捷提问且转义 URL', () => {
  const html = renderAssistantPageBody('/api/chat?a=1&b="x"');
  assert.ok(html.includes('<h1>问车参</h1>'));
  assert.ok(html.includes('回答由 AI 基于车参公开数据生成，请以页面参数、来源与车评人原评测为准'));
  assert.ok(
    html.includes('data-chat-url="/api/chat?a=1&amp;b=&quot;x&quot;"'),
    'data-chat-url 需要转义'
  );
  assert.ok(html.includes('data-health-url="/api/health"'));
  assert.ok(html.includes('id="assistant-messages"'));
  assert.ok(html.includes('id="assistant-status"'));
  assert.ok(html.includes('id="assistant-form"'));
  assert.ok(html.includes('<textarea'));
  assert.ok(html.includes('maxlength="4000"'));
  assert.ok(html.includes('id="assistant-stop"'));
  assert.ok(html.includes('id="assistant-clear"'));
  const promptCount = (html.match(/data-prompt="/g) ?? []).length;
  assert.ok(promptCount >= 3, '至少三个快捷提问按钮');
  assert.equal(html.includes('<script'), false, '页面主体不应含内联脚本');
  assert.equal(html.includes('apiKey'), false);
  assert.equal(html.includes('LLM_API_KEY'), false);
});

test('assistant-core：请求历史裁剪为最近消息且以 user 开头', () => {
  const messages: ChatMessage[] = Array.from({ length: 25 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `m${i}`,
  }));
  const recent = buildRequestMessages(messages, 20);
  assert.equal(recent.length, 19);
  assert.equal(recent[0].role, 'user');
  assert.equal(recent[0].content, 'm6');
  assert.equal(recent[recent.length - 1].content, 'm24');

  const twenty: ChatMessage[] = Array.from({ length: 20 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `n${i}`,
  }));
  assert.deepEqual(buildRequestMessages(twenty, 20), twenty);

  assert.deepEqual(
    buildRequestMessages(
      [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
        { role: 'assistant', content: 'c' },
      ],
      2
    ),
    []
  );
  assert.deepEqual(buildRequestMessages(messages, 0), []);
});

test('assistant-core：存储消息容错解析、SSE 解析与错误映射', () => {
  assert.deepEqual(
    parseStoredMessages(
      JSON.stringify([
        { role: 'user', content: '你好' },
        { role: 'system', content: 'ignore' },
        { role: 'assistant', content: 123 },
        { role: 'assistant', content: '回答' },
      ])
    ),
    [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '回答' },
    ]
  );
  assert.deepEqual(parseStoredMessages('{broken'), []);
  assert.deepEqual(parseStoredMessages(JSON.stringify({ role: 'user' })), []);

  assert.deepEqual(
    parseSseChunk('data: {"type":"status","message":"查询中"}\ndata: {bad}\n: note\ndata: {"type":"delta","text":"好"}'),
    [
      { type: 'status', message: '查询中' },
      { type: 'delta', text: '好' },
    ]
  );
  const buffer =
    'data: {"type":"status","message":"a"}\n\ndata: {"type":"delta","text":"你"}\n\ndata: {"type":"do';
  const parsed = parseSseBuffer(buffer);
  assert.deepEqual(parsed.events, [
    { type: 'status', message: 'a' },
    { type: 'delta', text: '你' },
  ]);
  assert.equal(parsed.rest, 'data: {"type":"do');

  assert.equal(errorMessage(503, ''), '助手暂不可用');
  assert.equal(errorMessage(429, 'rate_limited'), '请求过于频繁，请稍后重试');
  assert.equal(errorMessage(413, 'payload_too_large'), '问题内容过长，请精简后重试');
  assert.equal(errorMessage(400, 'invalid_request'), '请求内容不合法，请检查后重试');
  assert.equal(errorMessage(500, ''), '请求失败，请稍后重试');
});

async function runBuild(dist: string, chatApiUrl: string): Promise<void> {
  await execFileAsync(
    process.execPath,
    ['--import', 'tsx', join(ROOT, 'packages', 'web', 'src', 'generate.ts')],
    {
      cwd: ROOT,
      env: { ...process.env, WEB_DIST: dist, CHAT_API_URL: chatApiUrl },
      timeout: 30000,
    }
  );
}

function listHtmlFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...listHtmlFiles(full));
    else if (entry.endsWith('.html')) files.push(full);
  }
  return files;
}

test('构建开关：未设置 CHAT_API_URL 时不生成助手页与任何入口', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'carcompare-web-off-'));
  try {
    await runBuild(dist, '');
    assert.equal(existsSync(join(dist, 'assistant.html')), false);
    assert.equal(existsSync(join(dist, 'assets', 'assistant.js')), false);
    for (const file of listHtmlFiles(dist)) {
      const html = readFileSync(file, 'utf8');
      assert.equal(html.includes('问车参'), false, `${file} 不应包含助手入口`);
      assert.equal(html.includes('/assistant.html'), false, `${file} 不应包含助手链接`);
    }
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test('构建开关：设置 CHAT_API_URL 时生成助手页、入口与打包脚本且无密钥', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'carcompare-web-on-'));
  try {
    await runBuild(dist, '/api/chat');
    assert.equal(existsSync(join(dist, 'assistant.html')), true);
    assert.equal(existsSync(join(dist, 'assets', 'assistant.js')), true);
    const assistant = readFileSync(join(dist, 'assistant.html'), 'utf8');
    assert.ok(assistant.includes('data-chat-url="/api/chat"'));
    assert.ok(assistant.includes('data-health-url="/api/health"'));
    assert.ok(assistant.includes('<meta name="robots" content="noindex">'));
    assert.ok(assistant.includes('src="/assets/assistant.js"'));

    assert.ok(readFileSync(join(dist, 'index.html'), 'utf8').includes('href="/assistant.html">问车参'));
    assert.ok(readFileSync(join(dist, 'guide.html'), 'utf8').includes('/assistant.html'));
    assert.ok(readFileSync(join(dist, 'series', 'li-l6.html'), 'utf8').includes('/assistant.html'));
    assert.equal(readFileSync(join(dist, 'sitemap.xml'), 'utf8').includes('assistant.html'), false);

    for (const file of [
      ...listHtmlFiles(dist),
      join(dist, 'assets', 'assistant.js'),
      join(dist, 'assets', 'app.js'),
    ]) {
      const text = readFileSync(file, 'utf8');
      assert.equal(/LLM_API_KEY|sk-[A-Za-z0-9]/.test(text), false, `${file} 不应包含密钥`);
    }
    assert.equal(readFileSync(join(dist, 'assets', 'assistant.js'), 'utf8').includes('innerHTML'), false);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});
