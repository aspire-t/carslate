import { FIELDS, GROUP_LABELS, type FieldDef, type FieldGroup } from './fields.js';
import type { LoadedTrim, SpecValue } from './types.js';

export interface CompareTrim {
  id: string;
  name: string;
  brand: string;
  series: string;
  seriesSlug: string;
}

export interface CompareCell {
  value: SpecValue | null;
  /** 展示文本 */
  display: string;
  best: boolean;
}

export interface CompareRow {
  key: string;
  label: string;
  unit?: string;
  differs: boolean;
  cells: CompareCell[];
  /** 该行取值情况：'same' 相同，'diff' 存在差异，'partial' 部分缺失 */
  status: 'same' | 'diff';
}

export interface CompareSection {
  group: FieldGroup;
  label: string;
  rows: CompareRow[];
}

export interface CompareResult {
  trims: CompareTrim[];
  sections: CompareSection[];
  /** 基于数据生成的确定性结论 */
  facts: string[];
}

const NUM_TOLERANCE = 0.005;

export function formatValue(field: FieldDef, value: SpecValue | null | undefined): string {
  if (value === undefined || value === null) return '—';
  switch (field.type) {
    case 'bool':
      return value ? '有' : '无';
    case 'enum':
      return field.options?.[String(value)] ?? String(value);
    case 'number': {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return String(value);
      // 避免浮点误差，最多保留两位小数并去掉多余的 0
      const rounded = Math.round(n * 100) / 100;
      const num = Number.isInteger(rounded) ? String(rounded) : String(rounded);
      return field.unit ? `${num} ${field.unit}` : num;
    }
    default:
      return String(value);
  }
}

function sameValue(field: FieldDef, a: SpecValue, b: SpecValue): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= NUM_TOLERANCE;
  }
  return String(a) === String(b);
}

export function compareTrims(trims: LoadedTrim[], fields: FieldDef[] = FIELDS): CompareResult {
  if (trims.length < 2) throw new Error('至少需要两个车型配置参与对比');

  const meta: CompareTrim[] = trims.map((t) => ({
    id: t.id,
    name: t.name,
    brand: t.brand,
    series: t.series,
    seriesSlug: t.seriesSlug,
  }));

  // 按字段分组
  const groupOrder: FieldGroup[] = ['basic', 'body', 'powertrain', 'charging', 'chassis', 'adas', 'cabin'];
  const sections: CompareSection[] = [];

  for (const group of groupOrder) {
    const groupFields = fields.filter((f) => f.group === group);
    const rows: CompareRow[] = [];

    for (const field of groupFields) {
      const raw = trims.map((t) => t.specs[field.key] ?? null);
      const present = raw.filter((v): v is SpecValue => v !== null && v !== undefined);

      // 全缺失则跳过该行，保持对比表干净
      if (present.length === 0) continue;

      let differs = false;
      for (let i = 0; i < raw.length; i++) {
        for (let j = i + 1; j < raw.length; j++) {
          const a = raw[i];
          const b = raw[j];
          if (a === null || b === null) continue;
          if (!sameValue(field, a, b)) differs = true;
        }
      }

      // 最优项：仅有方向且所有值都存在时判定；缺值时在存在的数值间比较
      const bestIndexes = new Set<number>();
      if (differs && field.type === 'number' && field.direction !== 'none' && present.length >= 2) {
        const nums = raw.map((v) => (typeof v === 'number' ? v : null));
        const nonNull = nums.filter((v): v is number => v !== null);
        if (nonNull.length >= 2) {
          const bestVal = field.direction === 'higher' ? Math.max(...nonNull) : Math.min(...nonNull);
          nums.forEach((v, i) => {
            if (v !== null && Math.abs(v - bestVal) <= NUM_TOLERANCE) bestIndexes.add(i);
          });
          // 全部相同则不标最优
          if (bestIndexes.size === raw.length) bestIndexes.clear();
        }
      }

      rows.push({
        key: field.key,
        label: field.label,
        unit: field.unit,
        differs,
        status: differs ? 'diff' : 'same',
        cells: raw.map((value, i) => ({
          value,
          display: formatValue(field, value),
          best: bestIndexes.has(i),
        })),
      });
    }

    if (rows.length > 0) {
      sections.push({ group, label: GROUP_LABELS[group], rows });
    }
  }

  return { trims: meta, sections, facts: buildFacts(trims, fields) };
}

function delta(a: number, b: number): string {
  const d = Math.round(Math.abs(a - b) * 100) / 100;
  return String(d);
}

/** 确定性结论：只陈述数据，不做主观推荐 */
export function buildFacts(trims: LoadedTrim[], fields: FieldDef[] = FIELDS): string[] {
  const facts: string[] = [];
  const names = trims.map((t) => `${t.series} ${t.name}`);

  const num = (t: LoadedTrim, key: string): number | null => {
    const v = t.specs[key];
    return typeof v === 'number' ? v : null;
  };

  // 价格
  const prices = trims.map((t) => num(t, 'price')).filter((v): v is number => v !== null);
  if (prices.length === trims.length) {
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    if (max - min > NUM_TOLERANCE) {
      const cheapest = trims.filter((t) => Math.abs(num(t, 'price')! - min) <= NUM_TOLERANCE).map((t) => t.series);
      facts.push(
        `指导价区间 ${min}–${max} 万元，相差 ${delta(min, max)} 万元；最低为 ${[...new Set(cheapest)].join('、')}。`
      );
    } else {
      facts.push(`指导价同为 ${min} 万元。`);
    }
  }

  // 续航
  const ranges = trims.map((t) => num(t, 'cltcRange')).filter((v): v is number => v !== null);
  if (ranges.length === trims.length && Math.max(...ranges) - Math.min(...ranges) > NUM_TOLERANCE) {
    const maxRange = Math.max(...ranges);
    const top = trims.filter((t) => Math.abs(num(t, 'cltcRange')! - maxRange) <= NUM_TOLERANCE);
    facts.push(`CLTC 纯电续航最长的是 ${top.map((t) => `${t.series}`).join('、')}，达 ${maxRange} km，与最短者相差 ${delta(Math.min(...ranges), maxRange)} km。`);
  }

  // 加速
  const acc = trims.map((t) => num(t, 'zeroTo100')).filter((v): v is number => v !== null);
  if (acc.length === trims.length && Math.max(...acc) - Math.min(...acc) > NUM_TOLERANCE) {
    const fastest = Math.min(...acc);
    const top = trims.filter((t) => Math.abs(num(t, 'zeroTo100')! - fastest) <= NUM_TOLERANCE);
    facts.push(`0-100km/h 加速最快的是 ${top.map((t) => `${t.series}`).join('、')}，${fastest} s。`);
  }

  // 动力
  const power = trims.map((t) => num(t, 'motorPower')).filter((v): v is number => v !== null);
  if (power.length === trims.length && Math.max(...power) - Math.min(...power) > NUM_TOLERANCE) {
    const topPower = Math.max(...power);
    const top = trims.filter((t) => Math.abs(num(t, 'motorPower')! - topPower) <= NUM_TOLERANCE);
    facts.push(`电机总功率最高的是 ${top.map((t) => `${t.series}`).join('、')}，${topPower} kW。`);
  }

  // 快充
  const fast = trims.map((t) => num(t, 'fastChargePower')).filter((v): v is number => v !== null);
  if (fast.length === trims.length && Math.max(...fast) - Math.min(...fast) > NUM_TOLERANCE) {
    const topFast = Math.max(...fast);
    const top = trims.filter((t) => Math.abs(num(t, 'fastChargePower')! - topFast) <= NUM_TOLERANCE);
    facts.push(`最大快充功率最高的是 ${top.map((t) => `${t.series}`).join('、')}，${topFast} kW。`);
  }

  // 独有配置（布尔字段）
  const boolFields = fields.filter((f) => f.type === 'bool' && f.group !== 'basic');
  const exclusive: string[] = [];
  for (const f of boolFields) {
    const vals = trims.map((t) => t.specs[f.key]);
    if (vals.some((v) => typeof v !== 'boolean')) continue;
    const trueCount = vals.filter((v) => v === true).length;
    if (trueCount === 1) {
      const idx = vals.findIndex((v) => v === true);
      exclusive.push(`${trims[idx].series} 独有${f.label}`);
    } else if (trueCount > 1 && trueCount < trims.length) {
      const idxs = vals.map((v, i) => (v === true ? i : -1)).filter((i) => i >= 0);
      exclusive.push(`${idxs.map((i) => trims[i].series).join('、')} 配备${f.label}`);
    }
  }
  if (exclusive.length > 0) {
    facts.push(`配置差异：${exclusive.slice(0, 8).join('；')}${exclusive.length > 8 ? ' 等' : ''}。`);
  }

  const dates = [...new Set(trims.flatMap((t) => t.sources.map((s) => s.retrievedAt)))].sort();
  if (dates.length > 0) {
    facts.push(`参数来源为品牌官网及工信部公告等公开信息，采集日期 ${dates.join('、')}；具体配置与价格以官方最新公布为准。`);
  }

  void names;
  return facts;
}
