import {
  buildIndex,
  compareTrims,
  filterCars,
  findReviewerViews,
  formatValue,
  FIELDS,
  FIELD_MAP,
  getTrim as findTrim,
  type CarFilter,
  type Coverage,
  type Dataset,
  type LoadedTrim,
  type ReviewDataset,
  type ReviewDimension,
  type ReviewerViewsResult,
  type Source,
  type SpecValue,
} from '@carcompare/data';

export const DISCLAIMER =
  '数据来自品牌官网与工信部公告等公开信息，每条参数附带来源与采集日期；仅陈述客观参数与差异，不做主观推荐。';

export interface ToolContext {
  dataset: Dataset;
  reviews: ReviewDataset;
  siteUrl: string;
}

export interface SearchCarsArgs {
  query?: string;
  limit?: number;
}

export function searchCars(ctx: ToolContext, args: SearchCarsArgs) {
  const index = buildIndex(ctx.dataset);
  const matched = filterCars(index, { query: args.query ?? '' });
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);
  return {
    query: args.query ?? '',
    total: matched.length,
    returned: Math.min(matched.length, limit),
    cars: matched.slice(0, limit).map((c) => ({
      id: c.id,
      brand: c.brand,
      series: c.series,
      name: c.name,
      coverage: c.coverage,
      priceWan: c.price,
      energyType: c.energyType,
      level: c.level,
      bodyType: c.bodyType,
      seats: c.seats,
      cltcRangeKm: c.cltcRange,
      zeroTo100s: c.zeroTo100,
      driveType: c.driveType,
      page: `${ctx.siteUrl}/series/${c.seriesSlug}.html#trim-${c.id}`,
    })),
    disclaimer: DISCLAIMER,
  };
}

export interface TrimDetailArgs {
  id: string;
}

export interface TrimDetail {
  id: string;
  brand: string;
  series: string;
  name: string;
  seriesSlug: string;
  coverage: Coverage;
  page: string;
  specs: Record<string, { label: string; value: string; raw: SpecValue | null; unit?: string }>;
  sources: Source[];
  updatedAt: string;
}

export function getTrimDetail(ctx: ToolContext, args: TrimDetailArgs): TrimDetail | null {
  const trim: LoadedTrim | undefined = findTrim(ctx.dataset, args.id);
  if (!trim) return null;
  const specs: TrimDetail['specs'] = {};
  for (const field of FIELDS) {
    const raw = trim.specs[field.key];
    if (raw === undefined) continue;
    specs[field.key] = {
      label: field.label,
      value: formatValue(field, raw),
      raw,
      ...(field.unit ? { unit: field.unit } : {}),
    };
  }
  const sources = trim.sources.filter((s) => trim.sourceIds.includes(s.id));
  const dates = sources.map((s) => s.retrievedAt).sort();
  return {
    id: trim.id,
    brand: trim.brand,
    series: trim.series,
    name: trim.name,
    seriesSlug: trim.seriesSlug,
    coverage: trim.coverage,
    page: `${ctx.siteUrl}/series/${trim.seriesSlug}.html#trim-${trim.id}`,
    specs,
    sources,
    updatedAt: dates[dates.length - 1] ?? '',
  };
}

export interface CompareTrimsArgs {
  ids: string[];
  includeSame?: boolean;
}

export interface CompareTrimsOutput {
  trims: Array<{ id: string; brand: string; series: string; name: string; page: string }>;
  sections: Array<{
    group: string;
    label: string;
    rows: Array<{
      key: string;
      label: string;
      differs: boolean;
      values: Array<{ display: string; raw: SpecValue | null }>;
    }>;
  }>;
  sources: Record<string, Source[]>;
  disclaimer: string;
}

export function compareTrimsTool(
  ctx: ToolContext,
  args: CompareTrimsArgs
): { ok: true; result: CompareTrimsOutput } | { ok: false; error: string } {
  const ids = args.ids ?? [];
  if (ids.length < 2) return { ok: false, error: '至少需要提供两个配置 id（2–4 个）' };
  if (ids.length > 4) return { ok: false, error: '一次最多对比 4 个配置' };
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) return { ok: false, error: 'ids 中存在重复的配置 id' };

  const trims: LoadedTrim[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const t = findTrim(ctx.dataset, id);
    if (t) trims.push(t);
    else missing.push(id);
  }
  if (missing.length > 0) {
    return { ok: false, error: `未找到以下配置 id：${missing.join('、')}。可先调用 search_cars 或 filter_cars 获取有效 id。` };
  }

  const cmp = compareTrims(trims);
  const sources: Record<string, Source[]> = {};
  for (const t of trims) {
    sources[t.id] = t.sources.filter((s) => t.sourceIds.includes(s.id));
  }

  return {
    ok: true,
    result: {
      trims: cmp.trims.map((t) => ({
        id: t.id,
        brand: t.brand,
        series: t.series,
        name: t.name,
        page: `${ctx.siteUrl}/series/${t.seriesSlug}.html#trim-${t.id}`,
      })),
      sections: cmp.sections
        .map((s) => ({
          group: s.group,
          label: s.label,
          rows: s.rows
            .filter((r) => args.includeSame || r.differs)
            .map((r) => ({
              key: r.key,
              label: r.label,
              differs: r.differs,
              values: r.cells.map((c) => ({ display: c.display, raw: c.value })),
            })),
        }))
        .filter((s) => s.rows.length > 0),
      sources,
      disclaimer: `${
        args.includeSame ? '列出全部参数。' : '仅列出存在差异的参数项（includeSame=true 可返回全部）。'
      }${DISCLAIMER}`,
    },
  };
}

export interface FilterCarsArgs {
  query?: string;
  minPrice?: number;
  maxPrice?: number;
  energyType?: string;
  bodyType?: string;
  seats?: number;
  minRange?: number;
  sort?: CarFilter['sort'];
}

export function filterCarsTool(ctx: ToolContext, args: FilterCarsArgs) {
  const index = buildIndex(ctx.dataset);
  const filter: CarFilter = {
    query: args.query,
    minPrice: args.minPrice,
    maxPrice: args.maxPrice,
    energyType: args.energyType,
    bodyType: args.bodyType,
    seats: args.seats,
    minRange: args.minRange,
    sort: args.sort,
  };
  const cars = filterCars(index, filter);
  return {
    filters: {
      query: args.query ?? null,
      minPrice: args.minPrice ?? null,
      maxPrice: args.maxPrice ?? null,
      energyType: args.energyType ?? null,
      bodyType: args.bodyType ?? null,
      seats: args.seats ?? null,
      minRange: args.minRange ?? null,
      sort: args.sort ?? null,
    },
    total: cars.length,
    cars: cars.map((c) => ({
      id: c.id,
      brand: c.brand,
      series: c.series,
      name: c.name,
      coverage: c.coverage,
      priceWan: c.price,
      energyType: c.energyType,
      level: c.level,
      bodyType: c.bodyType,
      seats: c.seats,
      cltcRangeKm: c.cltcRange,
      zeroTo100s: c.zeroTo100,
      driveType: c.driveType,
      page: `${ctx.siteUrl}/series/${c.seriesSlug}.html#trim-${c.id}`,
    })),
    disclaimer: DISCLAIMER,
  };
}

export interface GetReviewerViewsArgs {
  series: string;
  dimension?: ReviewDimension;
}

export function getReviewerViewsTool(
  ctx: ToolContext,
  args: GetReviewerViewsArgs
): ReviewerViewsResult {
  return findReviewerViews(
    ctx.reviews,
    ctx.dataset.series.map((s) => ({ slug: s.slug, brand: s.brand, series: s.series })),
    args.series,
    args.dimension
  );
}

// 导出供描述/测试使用
export const FIELD_COUNT = FIELD_MAP.size;
