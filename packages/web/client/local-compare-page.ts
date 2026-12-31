import { compareTrims } from '../../data/src/compare';
import { FIELD_MAP } from '../../data/src/fields';
import { removeFromShortlist, type ShortlistStorage } from '../../data/src/shortlist';
import type { LoadedTrim } from '../../data/src/types';
import type { CompareResult } from '../../data/src/compare';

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

type ParsedIds = { ids: string[] } | { error: string };

function parseIds(search: string): ParsedIds {
  const raw = new URLSearchParams(search).get('ids');
  if (raw === null || raw.trim() === '') {
    return { error: '缺少 ids 参数：请从「我的候选」选择 2–4 个配置后再进入本地对比。' };
  }
  const parts = raw.split(',');
  if (parts.some((part) => part.trim() === '')) {
    return { error: 'ids 参数格式不正确，请返回「我的候选」重新选择。' };
  }
  const ids = parts.map((part) => part.trim());
  const unique = new Set(ids);
  if (unique.size !== ids.length) {
    return { error: 'ids 参数中存在重复的配置，请返回「我的候选」重新选择。' };
  }
  if (ids.length < 2) {
    return { error: `至少需要 2 个配置才能对比（当前 ${ids.length} 个），请返回「我的候选」再选择。` };
  }
  if (ids.length > 4) {
    return { error: `最多支持 4 个配置同时对比（当前 ${ids.length} 个），请返回「我的候选」精简后再对比。` };
  }
  return { ids };
}

async function loadTrims(): Promise<LoadedTrim[]> {
  const response = await fetch('/api/trims.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as { trims?: unknown };
  if (!Array.isArray(payload.trims)) throw new Error('trims.json 格式不正确');
  return payload.trims as LoadedTrim[];
}

function buildTable(result: CompareResult): HTMLTableElement {
  const colCount = result.trims.length + 1;
  const table = make('table', 'compare-table');
  table.id = 'compare-table';

  const thead = make('thead');
  const headRow = make('tr');
  headRow.appendChild(make('th', undefined, '参数'));
  for (const trim of result.trims) {
    const th = make('th');
    const seriesLink = make('a', undefined, `${trim.brand} ${trim.series}`);
    seriesLink.href = `/series/${trim.seriesSlug}.html`;
    th.appendChild(seriesLink);
    th.appendChild(make('br'));
    th.appendChild(make('span', 'muted', trim.name));
    const actions = make('div', 'trim-head-actions');
    const removeButton = make('button', 'remove-compare', '移除');
    removeButton.type = 'button';
    removeButton.dataset.trimId = trim.id;
    removeButton.setAttribute('aria-label', `从候选和本次对比中移除 ${trim.brand} ${trim.series} ${trim.name}`);
    actions.appendChild(removeButton);
    th.appendChild(actions);
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  for (const section of result.sections) {
    const tbody = make('tbody');
    const groupRow = make('tr', 'group-row');
    const groupTh = make('th', undefined, section.label);
    groupTh.colSpan = colCount;
    groupRow.appendChild(groupTh);
    tbody.appendChild(groupRow);

    for (const row of section.rows) {
      const tr = make('tr');
      tr.dataset.differs = row.differs ? '1' : '0';
      const labelCell = make('td');
      const labelLink = make('a', undefined, row.label);
      labelLink.href = `/dictionary.html#field-${encodeURIComponent(row.key)}`;
      labelCell.appendChild(labelLink);
      if (row.unit) labelCell.appendChild(document.createTextNode(`（${row.unit}）`));
      tr.appendChild(labelCell);

      const isNum = FIELD_MAP.get(row.key)?.type === 'number';
      for (const cell of row.cells) {
        tr.appendChild(make('td', isNum ? 'num' : undefined, cell.display));
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  }

  return table;
}

export function bootLocalComparePage(storage: ShortlistStorage | null): void {
  const status = el<HTMLElement>('local-compare-status');
  const wrap = el<HTMLElement>('local-compare-wrap');
  const root = el<HTMLElement>('local-compare-table');
  const diffToggle = el<HTMLInputElement>('diff-only');
  if (!status || !wrap || !root) return;

  let ids: string[] = [];
  let trimById = new Map<string, LoadedTrim>();

  const showError = (message: string): void => {
    wrap.hidden = true;
    status.hidden = false;
    status.className = 'panel local-compare-status compare-error';
    status.textContent = message;
    root.replaceChildren();
  };

  const syncUrl = (nextIds: string[]): void => {
    const base = window.location.pathname || '/compare/local.html';
    const next = nextIds.length
      ? `${base}?ids=${nextIds.map((id) => encodeURIComponent(id)).join(',')}`
      : base;
    try {
      window.history.replaceState(null, '', next);
    } catch {
      // 某些环境不允许修改历史记录，保持当前地址不影响对比
    }
  };

  const applyDiffOnly = (): void => {
    const table = root.querySelector<HTMLTableElement>('table.compare-table');
    if (!diffToggle || !table) return;
    table.classList.toggle('diff-only', diffToggle.checked);
    table.querySelectorAll<HTMLTableRowElement>('tr.group-row').forEach((groupRow) => {
      let next = groupRow.nextElementSibling as HTMLTableRowElement | null;
      let hasVisible = false;
      while (next && !next.classList.contains('group-row')) {
        if (!diffToggle.checked || next.dataset.differs !== '0') hasVisible = true;
        next = next.nextElementSibling as HTMLTableRowElement | null;
      }
      groupRow.style.display = hasVisible ? '' : 'none';
    });
  };

  diffToggle?.addEventListener('change', applyDiffOnly);

  const render = (): void => {
    const selected = ids
      .map((id) => trimById.get(id))
      .filter((trim): trim is LoadedTrim => trim !== undefined);
    if (selected.length < 2) {
      showError(
        `至少需要 2 个配置才能对比（当前 ${selected.length} 个），请返回「我的候选」重新选择。`
      );
      return;
    }
    const result = compareTrims(selected);
    root.replaceChildren(buildTable(result));
    status.hidden = true;
    wrap.hidden = false;
    applyDiffOnly();
  };

  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button.remove-compare');
    if (!(button instanceof HTMLButtonElement)) return;
    const id = button.dataset.trimId;
    if (!id) return;
    if (storage) removeFromShortlist(storage, id);
    ids = ids.filter((value) => value !== id);
    syncUrl(ids);
    if (ids.length < 2) {
      showError(
        `至少需要 2 个配置才能对比（已移除 1 个，当前 ${ids.length} 个）。已移除的配置同时从「我的候选」删除，请返回重新选择。`
      );
      return;
    }
    render();
  });

  const parsed = parseIds(window.location.search);
  if ('error' in parsed) {
    showError(parsed.error);
    return;
  }
  ids = parsed.ids;
  status.hidden = false;
  status.className = 'panel local-compare-status';
  status.textContent = '正在加载对比数据…';
  wrap.hidden = true;

  void loadTrims()
    .then((trims) => {
      trimById = new Map(trims.map((trim) => [trim.id, trim]));
      const missing = ids.filter((id) => !trimById.has(id));
      if (missing.length > 0) {
        showError(`以下配置 id 在当前数据中不存在：${missing.join('、')}。请返回「我的候选」重新选择。`);
        return;
      }
      render();
    })
    .catch(() => {
      showError('配置数据加载失败，请稍后刷新页面重试。');
    });
}
