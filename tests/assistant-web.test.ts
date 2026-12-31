import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assistantHealthUrl,
  renderAssistantPageBody,
} from '../packages/web/src/assistant-page';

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
  assert.ok(html.includes('id="assistant-stop"'));
  assert.ok(html.includes('id="assistant-clear"'));
  const promptCount = (html.match(/data-prompt="/g) ?? []).length;
  assert.ok(promptCount >= 3, '至少三个快捷提问按钮');
  assert.equal(html.includes('<script'), false, '页面主体不应含内联脚本');
  assert.equal(html.includes('apiKey'), false);
  assert.equal(html.includes('LLM_API_KEY'), false);
});
