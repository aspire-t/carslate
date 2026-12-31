function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function isAbsoluteUrl(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(value);
}

export function assistantHealthUrl(chatApiUrl: string): string {
  const raw = chatApiUrl.trim();
  const parsed = new URL(raw, 'http://placeholder.invalid');
  const absolute = isAbsoluteUrl(raw);
  if (parsed.pathname.endsWith('/api/chat')) {
    const healthPath = `${parsed.pathname.slice(0, -'/chat'.length)}/health`;
    return absolute ? `${parsed.origin}${healthPath}` : healthPath;
  }
  return absolute ? `${parsed.origin}/api/health` : '/api/health';
}

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: '按预算筛候选',
    prompt: '我想在 15–20 万元之间选一辆 SUV，有哪些符合条件的配置？',
  },
  {
    label: '对比两款配置',
    prompt: '帮我对比小米 YU7 和特斯拉 Model Y 的公开参数差异，只列差异项。',
  },
  {
    label: '车评人怎么看空间',
    prompt: '车评人怎么评价小米 YU7 的空间？请逐条注明车评人、平台、日期和原文链接。',
  },
  {
    label: '到店确认清单',
    prompt: '给我一份乐道 L60 的到店确认清单。',
  },
];

export function renderAssistantPageBody(chatApiUrl: string): string {
  const healthUrl = assistantHealthUrl(chatApiUrl);
  const prompts = QUICK_PROMPTS.map(
    ({ label, prompt }) =>
      `<button type="button" class="pill assistant-prompt" data-prompt="${esc(prompt)}">${esc(label)}</button>`
  ).join('\n      ');

  return `<section class="hero assistant-hero">
  <h1>问车参</h1>
  <p>回答由 AI 基于车参公开数据生成，请以页面参数、来源与车评人原评测为准。</p>
  <div class="meta"><span>不评分、不排名、不推荐购买哪辆；只陈述公开参数与车评人原话出处</span></div>
</section>

<section class="panel assistant-panel">
  <div id="assistant-app" data-chat-url="${esc(chatApiUrl)}" data-health-url="${esc(healthUrl)}">
    <div id="assistant-messages" class="assistant-messages" role="log" aria-live="polite"></div>
    <div class="assistant-prompts" aria-label="快捷提问">
      ${prompts}
    </div>
    <p id="assistant-status" class="assistant-status" role="status"></p>
    <form id="assistant-form" class="assistant-form">
      <label class="assistant-label" for="assistant-input">输入你的选车问题</label>
      <textarea id="assistant-input" name="message" rows="3" maxlength="4000" placeholder="例如：20 万以内有哪些 5 座纯电 SUV？" autocomplete="off"></textarea>
      <div class="assistant-actions">
        <button id="assistant-send" type="submit" class="button">发送</button>
        <button id="assistant-stop" type="button" class="button secondary" disabled>停止</button>
        <button id="assistant-clear" type="button" class="button secondary">清空</button>
      </div>
    </form>
    <p class="muted assistant-privacy">对话只保存在当前浏览器标签页，刷新后仍可继续；车参不收集手机号，也不提供询价或销售线索服务。</p>
  </div>
</section>
<noscript><p class="muted">需要启用 JavaScript 才能使用问车参助手。</p></noscript>`;
}
