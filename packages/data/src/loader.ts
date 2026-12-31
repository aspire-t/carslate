import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import type { Dataset, LoadedSeries, LoadedTrim, Series, Trim } from './types.js';

export const DATA_DIR = process.env.CARCOMPARE_DATA_DIR
  ? process.env.CARCOMPARE_DATA_DIR.replace(/\/?$/, '/')
  : fileURLToPath(new URL('../../../data/', import.meta.url));
export const SERIES_DIR = join(DATA_DIR, 'series');

export function loadSeriesFile(filePath: string): Series {
  const raw = readFileSync(filePath, 'utf8');
  const data = parse(raw) as Series;
  return data;
}

export function loadDataset(seriesDir: string = SERIES_DIR): Dataset {
  if (!existsSync(seriesDir)) return { series: [], trims: [] };
  const files = readdirSync(seriesDir)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .sort();
  const series: LoadedSeries[] = [];
  const trims: LoadedTrim[] = [];
  for (const file of files) {
    const s = loadSeriesFile(join(seriesDir, file));
    series.push(s);
    for (const t of s.trims) {
      trims.push({
        ...t,
        brand: s.brand,
        series: s.series,
        seriesSlug: s.slug,
        coverage: s.coverage,
        sources: s.sources,
      });
    }
  }
  return { series, trims };
}
