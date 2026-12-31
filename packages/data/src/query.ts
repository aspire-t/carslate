import type { Coverage, Dataset, LoadedTrim } from './types.js';

export interface CarIndexItem {
  id: string;
  name: string;
  brand: string;
  series: string;
  seriesSlug: string;
  coverage: Coverage;
  price: number | null;
  energyType: string | null;
  level: string | null;
  bodyType: string | null;
  seats: number | null;
  cltcRange: number | null;
  zeroTo100: number | null;
  driveType: string | null;
}

function num(t: LoadedTrim, key: string): number | null {
  const v = t.specs[key];
  return typeof v === 'number' ? v : null;
}
function str(t: LoadedTrim, key: string): string | null {
  const v = t.specs[key];
  return typeof v === 'string' ? v : null;
}

export function buildIndex(dataset: Dataset): CarIndexItem[] {
  return dataset.trims.map((t) => ({
    id: t.id,
    name: t.name,
    brand: t.brand,
    series: t.series,
    seriesSlug: t.seriesSlug,
    coverage: t.coverage,
    price: num(t, 'price'),
    energyType: str(t, 'energyType'),
    level: str(t, 'level'),
    bodyType: str(t, 'bodyType'),
    seats: num(t, 'seats'),
    cltcRange: num(t, 'cltcRange'),
    zeroTo100: num(t, 'zeroTo100'),
    driveType: str(t, 'driveType'),
  }));
}

export interface CarFilter {
  query?: string;
  minPrice?: number;
  maxPrice?: number;
  energyType?: string;
  bodyType?: string;
  seats?: number;
  minRange?: number;
  seriesSlug?: string;
  sort?: 'price_asc' | 'price_desc' | 'range_desc' | 'accel_asc';
}

export function filterCars(items: CarIndexItem[], filter: CarFilter): CarIndexItem[] {
  const q = filter.query?.trim().toLowerCase().replace(/\s+/g, '') ?? '';
  let out = items.filter((it) => {
    if (q) {
      const hay = `${it.brand}${it.series}${it.name}`.toLowerCase().replace(/\s+/g, '');
      if (!hay.includes(q)) return false;
    }
    if (filter.minPrice !== undefined && (it.price === null || it.price < filter.minPrice)) return false;
    if (filter.maxPrice !== undefined && (it.price === null || it.price > filter.maxPrice)) return false;
    if (filter.energyType && it.energyType !== filter.energyType) return false;
    if (filter.bodyType && it.bodyType !== filter.bodyType) return false;
    if (filter.seats !== undefined && it.seats !== filter.seats) return false;
    if (filter.minRange !== undefined && (it.cltcRange === null || it.cltcRange < filter.minRange)) return false;
    if (filter.seriesSlug && it.seriesSlug !== filter.seriesSlug) return false;
    return true;
  });

  if (filter.sort) {
    const by = (a: number | null, b: number | null, dir: 1 | -1) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a - b) * dir;
    };
    const sortKey: Record<NonNullable<CarFilter['sort']>, (a: CarIndexItem, b: CarIndexItem) => number> = {
      price_asc: (a, b) => by(a.price, b.price, 1),
      price_desc: (a, b) => by(a.price, b.price, -1),
      range_desc: (a, b) => by(a.cltcRange, b.cltcRange, -1),
      accel_asc: (a, b) => by(a.zeroTo100, b.zeroTo100, 1),
    };
    out = out.slice().sort(sortKey[filter.sort]);
  }
  return out;
}
