/**
 * 新手引导纯逻辑：只按硬条件筛选（预算、车身、能源、座位），
 * “在意项”（focus）只调整参数分组顺序，不影响入选，不排序、不打分。
 */

import type { FieldGroup } from './fields.js';
import type { CarIndexItem } from './query.js';

export type BudgetRange = '15-20' | '20-25' | '25-30';
export type GuideBodyType = 'suv' | 'sedan' | 'mpv';
export type GuideEnergyType = 'bev' | 'phev' | 'erev';
export type FocusArea = 'space' | 'range' | 'smart' | 'comfort' | 'power';

export interface GuideFilters {
  budget: BudgetRange;
  bodyType?: GuideBodyType;
  energyType?: GuideEnergyType;
  seats?: 5 | 6 | 7;
  focus?: FocusArea;
}

const BODY_TYPES: readonly GuideBodyType[] = ['suv', 'sedan', 'mpv'];
const ENERGY_TYPES: readonly GuideEnergyType[] = ['bev', 'phev', 'erev'];
const SEATS_VALUES: readonly (5 | 6 | 7)[] = [5, 6, 7];
const FOCUS_AREAS: readonly FocusArea[] = ['space', 'range', 'smart', 'comfort', 'power'];
const BUDGET_RANGES: readonly BudgetRange[] = ['15-20', '20-25', '25-30'];

/** 查询参数键名：/guide.html?budget=15-20&body=suv&energy=bev&seats=5&focus=space */
const PARAM_KEYS = {
  budget: 'budget',
  bodyType: 'body',
  energyType: 'energy',
  seats: 'seats',
  focus: 'focus',
} as const;

/** 预算区间左闭右开，25-30 含 30 万 */
function inBudget(price: number, budget: BudgetRange): boolean {
  switch (budget) {
    case '15-20':
      return price >= 15 && price < 20;
    case '20-25':
      return price >= 20 && price < 25;
    case '25-30':
      return price >= 25 && price <= 30;
  }
}

/** 读取可选参数：缺省返回 undefined，取值不在允许集合内返回 null（表示非法） */
function readOptional<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[]
): T | null | undefined {
  const raw = params.get(key);
  if (raw === null) return undefined;
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

export function parseGuideParams(params: URLSearchParams): GuideFilters | null {
  const budgetRaw = params.get(PARAM_KEYS.budget);
  if (budgetRaw === null) return null;
  if (!(BUDGET_RANGES as readonly string[]).includes(budgetRaw)) return null;

  const bodyType = readOptional(params, PARAM_KEYS.bodyType, BODY_TYPES);
  const energyType = readOptional(params, PARAM_KEYS.energyType, ENERGY_TYPES);
  const focus = readOptional(params, PARAM_KEYS.focus, FOCUS_AREAS);
  if (bodyType === null || energyType === null || focus === null) return null;

  const seatsRaw = params.get(PARAM_KEYS.seats);
  let seats: 5 | 6 | 7 | undefined;
  if (seatsRaw !== null) {
    const match = SEATS_VALUES.find((v) => String(v) === seatsRaw);
    if (match === undefined) return null;
    seats = match;
  }

  const filters: GuideFilters = { budget: budgetRaw as BudgetRange };
  if (bodyType !== undefined) filters.bodyType = bodyType;
  if (energyType !== undefined) filters.energyType = energyType;
  if (seats !== undefined) filters.seats = seats;
  if (focus !== undefined) filters.focus = focus;
  return filters;
}

export function toGuideParams(filters: GuideFilters): URLSearchParams {
  const params = new URLSearchParams();
  params.set(PARAM_KEYS.budget, filters.budget);
  if (filters.bodyType !== undefined) params.set(PARAM_KEYS.bodyType, filters.bodyType);
  if (filters.energyType !== undefined) params.set(PARAM_KEYS.energyType, filters.energyType);
  if (filters.seats !== undefined) params.set(PARAM_KEYS.seats, String(filters.seats));
  if (filters.focus !== undefined) params.set(PARAM_KEYS.focus, filters.focus);
  return params;
}

/** 按硬条件筛选，保持输入顺序，不排序；缺失字段不匹配任何非空条件 */
export function filterGuideTrims(items: CarIndexItem[], filters: GuideFilters): CarIndexItem[] {
  return items.filter((it) => {
    if (it.price === null || !inBudget(it.price, filters.budget)) return false;
    if (filters.bodyType !== undefined && it.bodyType !== filters.bodyType) return false;
    if (filters.energyType !== undefined && it.energyType !== filters.energyType) return false;
    if (filters.seats !== undefined && it.seats !== filters.seats) return false;
    return true;
  });
}

const BASE_GROUP_ORDER: readonly FieldGroup[] = [
  'basic',
  'body',
  'powertrain',
  'charging',
  'chassis',
  'adas',
  'cabin',
];

const FOCUS_LEAD_GROUPS: Record<FocusArea, readonly FieldGroup[]> = {
  space: ['body'],
  range: ['charging', 'powertrain'],
  smart: ['adas'],
  comfort: ['cabin'],
  power: ['powertrain'],
};

/** 无 focus 用基础顺序；有 focus 时把对应分组提前，其余分组保持原相对顺序 */
export function prioritizedGroups(focus?: FocusArea): FieldGroup[] {
  const base = BASE_GROUP_ORDER.slice();
  if (focus === undefined) return base;
  const lead = FOCUS_LEAD_GROUPS[focus];
  return [...lead, ...base.filter((g) => !lead.includes(g))];
}
