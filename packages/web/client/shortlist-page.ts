import { FIELD_MAP } from '../../data/src/fields';
import { formatValue } from '../../data/src/compare';
import { buildChecklist } from '../../data/src/checklist';
import {
  readShortlist,
  removeFromShortlist,
  SHORTLIST_MAX,
  type ShortlistStorage,
} from '../../data/src/shortlist';
import type { LoadedTrim } from '../../data/src/types';

const KEY_PARAMS = [
  'level',
  'bodyType',
  'energyType',
  'seats',
  'cltcRange',
  'batteryCapacity',
  'motorPower',
  'zeroTo100',
] as const;

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function fieldValue(trim: LoadedTrim, key: string): string {
  const field = FIELD_MAP.get(key);
  const raw = trim.specs[key] ?? null;
  if (!field) return raw === null ? '—' : String(raw);
  return formatValue(field, raw);
}

function appendFieldLabel(parent: HTMLElement, key: string): void {
  const label = FIELD_MAP.get(key)?.label ?? key;
  const link = make('a', undefined, label);
  link.href = `/dictionary.html#field-${key}`;
  parent.appendChild(link);
}

async function loadTrims(): Promise<LoadedTrim[]> {
  const response = await fetch('/api/trims.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as { trims?: unknown };
  if (!Array.isArray(payload.trims)) throw new Error('trims.json 格式不正确');
  return payload.trims as LoadedTrim[];
}

export function bootShortlistPage(storage: ShortlistStorage | null): void {
  const list = el<HTMLElement>('shortlist-list');
  if (!list) return;

  const compareLink = el<HTMLAnchorElement>('shortlist-compare');
  const compareHint = el<HTMLElement>('shortlist-compare-hint');
  const notice = el<HTMLElement>('shortlist-notice');
  const printButton = el<HTMLButtonElement>('print-checklist');

  printButton?.addEventListener('click', () => window.print());

  if (compareLink) {
    compareLink.addEventListener('click', (event) => {
      if (compareLink.getAttribute('aria-disabled') === 'true') event.preventDefault();
    });
  }

  const setCompareLink = (ids: string[]): void => {
    if (!compareLink) return;
    if (ids.length >= 2) {
      compareLink.href = `/compare/local.html?ids=${ids.map((id) => encodeURIComponent(id)).join(',')}`;
      compareLink.classList.remove('is-disabled');
      compareLink.removeAttribute('aria-disabled');
      compareLink.removeAttribute('tabindex');
      if (compareHint) compareHint.textContent = `已选 ${ids.length} 个配置，可并排对比。`;
    } else {
      compareLink.removeAttribute('href');
      compareLink.classList.add('is-disabled');
      compareLink.setAttribute('aria-disabled', 'true');
      compareLink.setAttribute('tabindex', '-1');
      if (compareHint) {
        compareHint.textContent = `至少选择 2 个配置后可并排对比（当前 ${ids.length} 个）。`;
      }
    }
  };

  const setNotice = (text: string): void => {
    if (notice) notice.textContent = text;
  };

  const showEmpty = (): void => {
    const wrap = make('div', 'empty-state');
    wrap.appendChild(
      make('p', 'muted', '候选清单为空。可以到「新手选车」按硬条件筛选，或在车系页点击「加入候选」。')
    );
    const links = make('div', 'pills');
    const guideLink = make('a', 'pill', '去新手选车');
    guideLink.href = '/guide.html';
    const homeLink = make('a', 'pill', '按车系浏览');
    homeLink.href = '/';
    links.append(guideLink, homeLink);
    wrap.appendChild(links);
    list.replaceChildren(wrap);
  };

  if (!storage) {
    setCompareLink([]);
    setNotice('浏览器未允许使用本地存储，无法读取或保存候选清单，请检查浏览器隐私设置。');
    list.replaceChildren(
      make('p', 'muted', '无法读取本地候选清单：浏览器未允许使用本地存储。')
    );
    return;
  }

  let trimById = new Map<string, LoadedTrim>();

  const renderCandidate = (trim: LoadedTrim): HTMLElement => {
    const card = make('article', 'shortlist-card');
    card.dataset.trimId = trim.id;

    const head = make('div', 'shortlist-head');
    const title = make('h3');
    const titleLink = make('a', undefined, `${trim.brand} ${trim.series} ${trim.name}`);
    titleLink.href = `/series/${trim.seriesSlug}.html#trim-${trim.id}`;
    title.appendChild(titleLink);
    head.appendChild(title);

    const price = make('div', 'price', fieldValue(trim, 'price'));
    head.appendChild(price);

    const removeButton = make('button', 'remove-candidate', '移除');
    removeButton.type = 'button';
    removeButton.dataset.trimId = trim.id;
    head.appendChild(removeButton);
    card.appendChild(head);

    const specs = make('dl', 'spec-grid shortlist-specs');
    for (const key of KEY_PARAMS) {
      const dt = make('dt');
      appendFieldLabel(dt, key);
      specs.append(dt, make('dd', undefined, fieldValue(trim, key)));
    }
    card.appendChild(specs);

    const checklist = make('div', 'checklist');
    checklist.appendChild(make('h4', 'checklist-title', '到店确认清单'));
    for (const section of buildChecklist(trim)) {
      const sectionEl = make('section', 'checklist-section');
      sectionEl.dataset.checklist = section.key;
      sectionEl.appendChild(make('h5', 'checklist-group-title', section.title));
      const ul = make('ul');
      for (const item of section.items) ul.appendChild(make('li', undefined, item));
      sectionEl.appendChild(ul);
      checklist.appendChild(sectionEl);
    }
    card.appendChild(checklist);
    return card;
  };

  const render = (): void => {
    if (!storage) return;
    let ids = readShortlist(storage);
    const missing = ids.filter((id) => !trimById.has(id));
    if (missing.length > 0) {
      for (const id of missing) removeFromShortlist(storage, id);
      ids = ids.filter((id) => trimById.has(id));
      setNotice(`已忽略 ${missing.length} 个在当前数据中不存在的候选配置。`);
    } else {
      setNotice('');
    }

    setCompareLink(ids);
    if (ids.length === 0) {
      showEmpty();
      return;
    }

    const nodes: Node[] = [];
    const count = make(
      'p',
      'muted shortlist-count',
      `当前候选 ${ids.length} 个（上限 ${SHORTLIST_MAX} 个）`
    );
    nodes.push(count);
    for (const id of ids) {
      const trim = trimById.get(id);
      if (trim) nodes.push(renderCandidate(trim));
    }
    list.replaceChildren(...nodes);
  };

  list.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button.remove-candidate');
    if (!(button instanceof HTMLButtonElement)) return;
    const id = button.dataset.trimId;
    if (!id || !storage) return;
    removeFromShortlist(storage, id);
    render();
  });

  void loadTrims()
    .then((trims) => {
      trimById = new Map(trims.map((trim) => [trim.id, trim]));
      render();
    })
    .catch(() => {
      setCompareLink([]);
      setNotice('配置数据加载失败，请稍后刷新页面重试。');
      list.replaceChildren(make('p', 'muted', '无法加载配置数据，候选清单暂时不可用。'));
    });
}
