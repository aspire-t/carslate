import { FIELD_MAP, GROUP_LABELS, type FieldGroup } from '../../data/src/fields';
import { formatValue } from '../../data/src/compare';
import {
  filterGuideTrims,
  parseGuideParams,
  prioritizedGroups,
  toGuideParams,
  type BudgetRange,
  type FocusArea,
  type GuideBodyType,
  type GuideEnergyType,
  type GuideFilters,
} from '../../data/src/guide';
import { buildIndex, type CarIndexItem } from '../../data/src/query';
import type { LoadedTrim } from '../../data/src/types';

const SUMMARY_FIELDS: Record<FieldGroup, readonly string[]> = {
  basic: ['price', 'level', 'bodyType', 'energyType', 'seats'],
  body: ['length', 'width', 'height', 'wheelbase'],
  powertrain: ['batteryCapacity', 'batteryType', 'cltcRange', 'motorPower', 'zeroTo100', 'driveType'],
  charging: ['heatPump', 'fastChargePower', 'fastChargeTime30to80', 'slowChargePower'],
  chassis: ['frontSuspension', 'rearSuspension', 'airSuspension', 'minTurningRadius'],
  adas: ['adasLevel', 'lidarCount', 'highwayNoa', 'cityNoa'],
  cabin: ['screenSize', 'hud', 'frontSeatHeat', 'frontSeatVent', 'fridge'],
};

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

export function bootGuidePage(): void {
  const results = el<HTMLElement>('guide-results');
  const budgetSel = el<HTMLSelectElement>('g-budget');
  const bodySel = el<HTMLSelectElement>('g-body');
  const energySel = el<HTMLSelectElement>('g-energy');
  const seatsSel = el<HTMLSelectElement>('g-seats');
  const focusSel = el<HTMLSelectElement>('g-focus');
  if (!results || !budgetSel || !bodySel || !energySel || !seatsSel || !focusSel) return;

  const form = el<HTMLFormElement>('guide-form');
  form?.addEventListener('submit', (event) => event.preventDefault());

  let dataState: 'loading' | 'ready' | 'error' = 'loading';
  let index: CarIndexItem[] = [];
  let trimById = new Map<string, LoadedTrim>();

  const populateForm = (filters: GuideFilters): void => {
    budgetSel.value = filters.budget;
    bodySel.value = filters.bodyType ?? '';
    energySel.value = filters.energyType ?? '';
    seatsSel.value = filters.seats === undefined ? '' : String(filters.seats);
    focusSel.value = filters.focus ?? '';
  };

  const resetForm = (): void => {
    budgetSel.value = '';
    bodySel.value = '';
    energySel.value = '';
    seatsSel.value = '';
    focusSel.value = '';
  };

  const selectedFilters = (): GuideFilters | null => {
    const budget = budgetSel.value;
    if (!budget) return null;
    const filters: GuideFilters = { budget: budget as BudgetRange };
    if (bodySel.value) filters.bodyType = bodySel.value as GuideBodyType;
    if (energySel.value) filters.energyType = energySel.value as GuideEnergyType;
    if (seatsSel.value) {
      const seats = Number(seatsSel.value);
      if (seats === 5 || seats === 6 || seats === 7) filters.seats = seats;
    }
    if (focusSel.value) filters.focus = focusSel.value as FocusArea;
    return filters;
  };

  const syncUrl = (filters: GuideFilters | null): void => {
    const base = window.location.pathname || '/guide.html';
    const next = filters ? `${base}?${toGuideParams(filters).toString()}` : base;
    try {
      window.history.replaceState(null, '', next);
    } catch {
      // 某些环境不允许修改历史记录，保持当前地址不影响筛选
    }
  };

  const showMessage = (text: string): void => {
    results.replaceChildren(make('p', 'muted', text));
  };

  const renderResultCard = (item: CarIndexItem, trim: LoadedTrim, focus?: FocusArea): HTMLElement => {
    const card = make('article', 'guide-result');
    card.dataset.trimId = item.id;

    const head = make('div', 'guide-result-head');
    const title = make('h3');
    const titleLink = make('a', undefined, `${item.brand} ${item.series} ${item.name}`);
    titleLink.href = `/series/${item.seriesSlug}.html#trim-${item.id}`;
    title.appendChild(titleLink);
    head.appendChild(title);

    const actions = make('div', 'guide-result-actions');
    const control = make('div', 'candidate-control');
    const addButton = make('button', 'add-candidate', '加入候选');
    addButton.type = 'button';
    addButton.dataset.trimId = item.id;
    const msg = make('span', 'candidate-msg');
    msg.setAttribute('role', 'status');
    control.append(addButton, msg);

    const viewLink = make('a', 'view-series-link', '查看车系');
    viewLink.href = `/series/${item.seriesSlug}.html#trim-${item.id}`;
    actions.append(control, viewLink);

    head.appendChild(actions);
    card.appendChild(head);

    const groups = make('div', 'guide-groups');
    for (const group of prioritizedGroups(focus)) {
      const section = make('section', 'guide-group');
      section.dataset.group = group;
      section.appendChild(make('h4', 'group-heading', GROUP_LABELS[group]));

      const dl = make('dl', 'spec-grid');
      for (const key of SUMMARY_FIELDS[group]) {
        const dt = make('dt');
        appendFieldLabel(dt, key);
        const dd = make('dd', undefined, fieldValue(trim, key));
        dl.append(dt, dd);
      }
      section.appendChild(dl);
      groups.appendChild(section);
    }
    card.appendChild(groups);
    return card;
  };

  const renderResults = (filters: GuideFilters | null): void => {
    if (filters === null) {
      showMessage('请选择预算区间后查看符合条件的配置。');
      return;
    }
    if (dataState === 'loading') {
      showMessage('正在加载配置数据…');
      return;
    }
    if (dataState === 'error') {
      showMessage('配置数据加载失败，请稍后刷新页面重试。');
      return;
    }

    const list = filterGuideTrims(index, filters);
    const fragments: Node[] = [];
    fragments.push(
      make(
        'p',
        'guide-count',
        `符合硬条件的配置：${list.length} 个（按数据录入顺序展示，不排序）`
      )
    );

    if (list.length === 0) {
      fragments.push(make('p', 'muted', '没有符合当前硬条件的配置，可以调整或清空部分条件后重试。'));
      results.replaceChildren(...fragments);
      return;
    }

    for (const item of list) {
      const trim = trimById.get(item.id);
      if (!trim) continue;
      fragments.push(renderResultCard(item, trim, filters.focus));
    }
    results.replaceChildren(...fragments);
  };

  const onFilterChange = (): void => {
    const filters = selectedFilters();
    syncUrl(filters);
    renderResults(filters);
  };

  for (const select of [budgetSel, bodySel, energySel, seatsSel, focusSel]) {
    select.addEventListener('change', onFilterChange);
  }

  const initial = parseGuideParams(new URLSearchParams(window.location.search));
  if (initial) {
    populateForm(initial);
    syncUrl(initial);
  } else {
    resetForm();
    if (window.location.search) syncUrl(null);
  }
  renderResults(initial);

  void loadTrims()
    .then((trims) => {
      trimById = new Map(trims.map((trim) => [trim.id, trim]));
      index = buildIndex({ series: [], trims });
      dataState = 'ready';
      renderResults(selectedFilters());
    })
    .catch(() => {
      dataState = 'error';
      renderResults(selectedFilters());
    });
}
