export type SpecValue = number | string | boolean;

export interface Source {
  id: string;
  /** miit = 工信部公告，official = 品牌官网配置页，other = 其他公开来源 */
  type: 'miit' | 'official' | 'other';
  title: string;
  url: string;
  /** ISO 日期，例如 2026-12-30 */
  retrievedAt: string;
}

export interface Trim {
  id: string;
  name: string;
  sourceIds: string[];
  specs: Record<string, SpecValue>;
}

export interface Series {
  brand: string;
  series: string;
  slug: string;
  sources: Source[];
  trims: Trim[];
}

export interface LoadedTrim extends Trim {
  brand: string;
  series: string;
  seriesSlug: string;
  sources: Source[];
}

export interface LoadedSeries extends Series {
  trims: Trim[];
}

export interface Dataset {
  series: LoadedSeries[];
  trims: LoadedTrim[];
}
