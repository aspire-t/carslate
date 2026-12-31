interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatEvent {
  type?: string;
  message?: string;
  text?: string;
}

const STORAGE_KEY = 'carcompare.assistant.messages.v1';
const UNAVAILABLE_TEXT = '助手暂不可用';

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object') return false;
  const item = value as { role?: unknown; content?: unknown };
  return (
    (item.role === 'user' || item.role === 'assistant') &&
    typeof item.content === 'string'
  );
}

function loadMessages(): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isChatMessage).map((m) => ({ role: m.role, content: m.content }));
  } catch {
    return [];
  }
}

function saveMessages(messages: ChatMessage[]): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
  } catch {
    // 浏览器禁用或写满本地存储时忽略，不影响当前对话
  }
}

function clearStoredMessages(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}

class ChatRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string) {
    super(`HTTP ${status}`);
    this.name = 'ChatRequestError';
    this.status = status;
    this.code = code;
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ChatRequestError) {
    if (error.status === 503 || error.code === 'assistant_not_configured') return UNAVAILABLE_TEXT;
    if (error.status === 429 || error.code === 'rate_limited') return '请求过于频繁，请稍后重试';
    if (error.status === 413 || error.code === 'payload_too_large') return '问题内容过长，请精简后重试';
    if (error.status === 400 || error.code === 'invalid_request') return '请求内容不合法，请检查后重试';
  }
  return '请求失败，请稍后重试';
}

function makeMessageElement(role: ChatMessage['role'], text: string): { wrapper: HTMLElement; bubble: HTMLElement } {
  const wrapper = document.createElement('div');
  wrapper.className = `assistant-message ${role}`;
  const roleLabel = document.createElement('div');
  roleLabel.className = 'assistant-role';
  roleLabel.textContent = role === 'user' ? '你' : '车参助手';
  const bubble = document.createElement('div');
  bubble.className = 'assistant-bubble';
  bubble.textContent = text;
  wrapper.append(roleLabel, bubble);
  return { wrapper, bubble };
}

function bootAssistantPage(): void {
  const app = el<HTMLElement>('assistant-app');
  const messagesEl = el<HTMLElement>('assistant-messages');
  const statusEl = el<HTMLElement>('assistant-status');
  const form = el<HTMLFormElement>('assistant-form');
  const input = el<HTMLTextAreaElement>('assistant-input');
  const sendButton = el<HTMLButtonElement>('assistant-send');
  const stopButton = el<HTMLButtonElement>('assistant-stop');
  const clearButton = el<HTMLButtonElement>('assistant-clear');
  if (!app || !messagesEl || !statusEl || !form || !input || !sendButton || !stopButton || !clearButton) {
    return;
  }

  const chatUrl = app.dataset.chatUrl?.trim() || '';
  const healthUrl = app.dataset.healthUrl?.trim() || '';
  const promptButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.assistant-prompt[data-prompt]')
  );

  let messages: ChatMessage[] = loadMessages();
  let unavailable = false;
  let busy = false;
  let controller: AbortController | null = null;
  let aborted = false;
  let runSeq = 0;

  const scrollToBottom = (): void => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const renderMessages = (): void => {
    messagesEl.replaceChildren();
    for (const message of messages) {
      const { wrapper } = makeMessageElement(message.role, message.content);
      messagesEl.appendChild(wrapper);
    }
    scrollToBottom();
  };

  const syncControls = (): void => {
    const disabled = unavailable || busy;
    input.disabled = unavailable;
    sendButton.disabled = disabled;
    stopButton.disabled = !busy || unavailable;
    for (const button of promptButtons) {
      button.disabled = disabled;
    }
  };

  const setStatus = (text: string): void => {
    statusEl.textContent = text;
  };

  const markUnavailable = (): void => {
    unavailable = true;
    syncControls();
    setStatus(UNAVAILABLE_TEXT);
  };

  const finishAssistantMessage = (
    wrapper: HTMLElement,
    bubble: HTMLElement,
    text: string
  ): void => {
    if (text.trim()) {
      messages.push({ role: 'assistant', content: text });
      saveMessages(messages);
      scrollToBottom();
    } else {
      wrapper.remove();
    }
    void bubble;
  };

  const handleSseChunk = (
    chunk: string,
    onEvent: (event: ChatEvent) => void
  ): void => {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice('data:'.length).trim();
      if (!payload) continue;
      try {
        const event = JSON.parse(payload) as ChatEvent;
        if (event && typeof event === 'object') onEvent(event);
      } catch {
        // 忽略格式不完整的单个事件，继续读取后续事件
      }
    }
  };

  const streamChat = async (
    body: { messages: ChatMessage[] },
    signal: AbortSignal,
    onEvent: (event: ChatEvent) => void
  ): Promise<void> => {
    const response = await fetch(chatUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) {
      let code = '';
      try {
        const payload = (await response.json()) as { error?: unknown };
        if (typeof payload.error === 'string') code = payload.error;
      } catch {
        // 错误响应不是 JSON 时使用通用提示
      }
      throw new ChatRequestError(response.status, code);
    }
    if (!response.body) throw new Error('响应不支持流式读取');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const chunk = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleSseChunk(chunk, onEvent);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleSseChunk(buffer, onEvent);
  };

  const sendMessage = async (): Promise<void> => {
    if (unavailable || busy) return;
    const content = input.value.trim();
    if (!content) {
      input.focus();
      return;
    }
    if (!chatUrl) {
      setStatus(errorMessage(undefined));
      return;
    }

    input.value = '';
    messages.push({ role: 'user', content });
    saveMessages(messages);
    renderMessages();

    busy = true;
    aborted = false;
    const myRun = ++runSeq;
    controller = new AbortController();
    syncControls();
    setStatus('正在思考…');

    const { wrapper, bubble } = makeMessageElement('assistant', '');
    messagesEl.appendChild(wrapper);
    scrollToBottom();

    let assistantText = '';
    const onEvent = (event: ChatEvent): void => {
      if (myRun !== runSeq) return;
      if (event.type === 'status') {
        if (typeof event.message === 'string') setStatus(event.message);
      } else if (event.type === 'delta') {
        if (typeof event.text === 'string') {
          assistantText += event.text;
          bubble.textContent = assistantText;
          scrollToBottom();
        }
      } else if (event.type === 'error') {
        setStatus(typeof event.message === 'string' ? event.message : '请求失败，请稍后重试');
      } else if (event.type === 'done') {
        // 流结束由 reader 返回 done 统一收尾
      }
    };

    try {
      await streamChat(
        { messages: messages.map(({ role, content: text }) => ({ role, content: text })) },
        controller.signal,
        onEvent
      );
      if (myRun !== runSeq) return;
      finishAssistantMessage(wrapper, bubble, assistantText);
      if (!statusEl.textContent || statusEl.textContent === '正在思考…' || statusEl.textContent.startsWith('正在查询')) {
        setStatus('');
      }
    } catch (error) {
      if (myRun !== runSeq) return;
      if (aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        finishAssistantMessage(wrapper, bubble, assistantText);
        setStatus('已停止');
      } else {
        finishAssistantMessage(wrapper, bubble, assistantText);
        setStatus(errorMessage(error));
      }
    } finally {
      if (myRun === runSeq) {
        busy = false;
        controller = null;
        syncControls();
      }
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void sendMessage();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  });

  stopButton.addEventListener('click', () => {
    if (!busy || !controller) return;
    aborted = true;
    controller.abort();
    setStatus('正在停止…');
  });

  clearButton.addEventListener('click', () => {
    runSeq++;
    aborted = true;
    controller?.abort();
    controller = null;
    busy = false;
    messages = [];
    clearStoredMessages();
    messagesEl.replaceChildren();
    setStatus('');
    syncControls();
  });

  for (const button of promptButtons) {
    button.addEventListener('click', () => {
      if (unavailable || busy) return;
      input.value = button.dataset.prompt || '';
      input.focus();
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else void sendMessage();
    });
  }

  renderMessages();
  syncControls();

  const checkHealth = async (): Promise<void> => {
    if (!healthUrl) return;
    try {
      const response = await fetch(healthUrl, { method: 'GET' });
      if (!response.ok) return;
      const payload = (await response.json()) as { configured?: unknown };
      if (payload && payload.configured === false) markUnavailable();
    } catch {
      // 健康检查失败不阻止用户尝试，提交时会显示具体错误提示
    }
  };

  void checkHealth();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootAssistantPage);
} else {
  bootAssistantPage();
}
