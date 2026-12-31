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

      rows.push({
        key: field.key,
        label: field.label,
        unit: field.unit,
        differs,
        status: differs ? 'diff' : 'same',
        cells: raw.map((value) => ({
          value,
          display: formatValue(field, value),
        })),
      });
    }

    if (rows.length > 0) {
      sections.push({ group, label: GROUP_LABELS[group], rows });
    }
  }

  return { trims: meta, sections };
}
