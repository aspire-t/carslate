export * from './fields.js';
export * from './types.js';
export { loadDataset, loadSeriesFile, DATA_DIR, SERIES_DIR } from './loader.js';
export { validateDataset, coverageReport, type ValidationIssue } from './validate.js';
export {
  compareTrims,
  formatValue,
  type CompareResult,
  type CompareRow,
  type CompareCell,
  type CompareSection,
  type CompareTrim,
} from './compare.js';
export { buildIndex, filterCars, type CarIndexItem, type CarFilter } from './query.js';
export { GLOSSARY, type GlossaryEntry } from './glossary.js';

import type { Dataset, LoadedSeries, LoadedTrim } from './types.js';

export function getSeries(dataset: Dataset, slug: string): LoadedSeries | undefined {
  return dataset.series.find((s) => s.slug === slug);
}

export function getTrim(dataset: Dataset, id: string): LoadedTrim | undefined {
  return dataset.trims.find((t) => t.id === id);
}
