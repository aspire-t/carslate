import { FIELDS, FIELD_MAP, requiredFields } from './fields.js';
import type { Coverage, Dataset, Series } from './types.js';

export interface ValidationIssue {
  file: string;
  level: 'error' | 'warning';
  message: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isValueOfType(value: unknown, type: string): boolean {
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'bool') return typeof value === 'boolean';
  if (type === 'enum') return typeof value === 'string';
  if (type === 'text') return typeof value === 'string' && value.trim().length > 0;
  return false;
}

/** 校验整个数据集，返回错误与警告 */
export function validateDataset(series: Series[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const slugSet = new Set<string>();
  const trimIdSet = new Set<string>();

  for (const s of series) {
    const file = s.slug ?? '(unknown)';
    const err = (message: string) => issues.push({ file, level: 'error', message });
    const warn = (message: string) => issues.push({ file, level: 'warning', message });

    if (s.coverage !== 'core' && s.coverage !== 'full') {
      err(`coverage 缺失或不合法: ${JSON.stringify(s.coverage)}（只允许 core 或 full）`);
    }
    const coverage: Coverage = s.coverage === 'core' ? 'core' : 'full';
    const required = requiredFields(coverage);

    if (!s.brand?.trim()) err('缺少 brand');
    if (!s.series?.trim()) err('缺少 series');
    if (!s.slug?.trim()) err('缺少 slug');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.slug ?? '')) err(`slug 格式不合法: ${s.slug}`);
    if (slugSet.has(s.slug)) err(`slug 重复: ${s.slug}`);
    slugSet.add(s.slug);

    if (!Array.isArray(s.sources) || s.sources.length === 0) {
      err('sources 不能为空，每个车系至少要有一条来源');
    }
    const sourceIds = new Set<string>();
    for (const src of s.sources ?? []) {
      if (!src.id) err('来源缺少 id');
      if (sourceIds.has(src.id)) err(`来源 id 重复: ${src.id}`);
      sourceIds.add(src.id);
      if (!['miit', 'official'].includes(src.type)) err(`来源 ${src.id} type 不合法（只允许 official 品牌官网或 miit 工信部公告）`);
      if (/autohome\.com\.cn|dongchedi\.com|zol\.com\.cn|pcauto\.com\.cn|yiche\.com/i.test(src.url ?? '')) {
        err(`来源 ${src.id} 不允许使用第三方汽车媒体数据`);
      }
      if (!src.title?.trim()) err(`来源 ${src.id} 缺少 title`);
      if (!/^https?:\/\//.test(src.url ?? '')) err(`来源 ${src.id} url 不合法`);
      if (!checkDate(src.retrievedAt ?? '')) err(`来源 ${src.id} retrievedAt 不合法: ${src.retrievedAt}`);
    }

    if (!Array.isArray(s.trims) || s.trims.length === 0) err('trims 不能为空');

    for (const t of s.trims ?? []) {
      const tErr = (message: string) => issues.push({ file, level: 'error', message: `[${t.id}] ${message}` });
      if (!t.id?.trim()) tErr('缺少 trim id');
      if (trimIdSet.has(t.id)) tErr('trim id 重复');
      trimIdSet.add(t.id);
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.id ?? '')) tErr('trim id 格式不合法');
      if (!t.name?.trim()) tErr('缺少 trim name');

      if (!Array.isArray(t.sourceIds) || t.sourceIds.length === 0) {
        tErr('sourceIds 不能为空，每个配置至少要挂一条来源');
      }
      for (const sid of t.sourceIds ?? []) {
        if (!sourceIds.has(sid)) tErr(`引用了不存在的来源: ${sid}`);
      }

      const specs = t.specs ?? {};
      for (const key of Object.keys(specs)) {
        if (!FIELD_MAP.has(key)) tErr(`未知字段: ${key}`);
      }
      for (const f of required) {
        if (specs[f.key] === undefined || specs[f.key] === null) {
          tErr(`缺少必填字段 ${f.key}（${f.label}）`);
        }
      }
      for (const f of FIELDS) {
        const v = specs[f.key];
        if (v === undefined || v === null) continue;
        if (!isValueOfType(v, f.type)) {
          tErr(`字段 ${f.key} 类型应为 ${f.type}，实际为 ${JSON.stringify(v)}`);
          continue;
        }
        if (f.type === 'enum' && f.options && typeof v === 'string' && !(v in f.options)) {
          tErr(`字段 ${f.key} 枚举值不合法: ${v}`);
        }
        if (f.type === 'number' && typeof v === 'number') {
          if (f.min !== undefined && v < f.min) tErr(`字段 ${f.key}=${v} 小于合理下限 ${f.min}`);
          if (f.max !== undefined && v > f.max) tErr(`字段 ${f.key}=${v} 大于合理上限 ${f.max}`);
        }
      }

      // 一致性提示：纯电车型电池容量与续航的粗略关系
      if (specs.energyType === 'bev' && typeof specs.cltcRange === 'number' && typeof specs.batteryCapacity === 'number') {
        const ratio = specs.cltcRange / specs.batteryCapacity;
        if (ratio > 12 || ratio < 3) {
          warn(`CLTC 续航/电池容量 = ${ratio.toFixed(2)} km/kWh 偏离常见范围，请复核`);
        }
      }
    }
  }

  if (series.length === 0) issues.push({ file: '-', level: 'error', message: '没有任何车系数据' });
  return issues;
}

/** 字段填充率报告 */
export function coverageReport(
  dataset: Dataset
): Array<{ series: string; coverage: Coverage; trims: number; filled: number; total: number; percent: number }> {
  return dataset.series.map((s) => {
    const required = requiredFields(s.coverage);
    let filled = 0;
    for (const t of s.trims) {
      for (const f of required) {
        if (t.specs[f.key] !== undefined && t.specs[f.key] !== null) filled++;
      }
    }
    const total = s.trims.length * required.length;
    return {
      series: `${s.brand} ${s.series}`,
      coverage: s.coverage,
      trims: s.trims.length,
      filled,
      total,
      percent: total ? Math.round((filled / total) * 1000) / 10 : 0,
    };
  });
}
