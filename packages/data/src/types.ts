export type SpecValue = number | string | boolean;

/** 数据覆盖档位：core 只要求 17 个核心字段，full 要求全部字段 */
export type Coverage = 'core' | 'full';

export interface Source {
  id: string;
  /** 数据只允许来自品牌官网或工信部公告 */
  type: 'official' | 'miit';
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
  coverage: Coverage;
  sources: Source[];
  trims: Trim[];
}

export interface LoadedTrim extends Trim {
  brand: string;
  series: string;
  seriesSlug: string;
  coverage: Coverage;
  sources: Source[];
}

export interface LoadedSeries extends Series {
  trims: Trim[];
}

export interface Dataset {
  series: LoadedSeries[];
  trims: LoadedTrim[];
}
