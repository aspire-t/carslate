export * from './fields.js';
export * from './types.js';
export * from './review-types.js';
export {
  loadReviewDataset,
  validateReviews,
  buildSeriesReviewView,
  findReviewerViews,
  REVIEWERS_FILE,
  REVIEWS_DIR,
  REVIEW_DISCLAIMER,
  REVIEW_USAGE,
} from './reviews.js';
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
export {
  parseGuideParams,
  toGuideParams,
  filterGuideTrims,
  prioritizedGroups,
  type BudgetRange,
  type GuideBodyType,
  type GuideEnergyType,
  type FocusArea,
  type GuideFilters,
} from './guide.js';
export {
  SHORTLIST_KEY,
  SHORTLIST_MAX,
  readShortlist,
  addToShortlist,
  removeFromShortlist,
  clearShortlist,
  type ShortlistStorage,
  type AddShortlistResult,
  type AddShortlistOutcome,
} from './shortlist.js';
export { buildChecklist, type ChecklistSection, type ChecklistTrim } from './checklist.js';

import type { Dataset, LoadedSeries, LoadedTrim } from './types.js';

export function getSeries(dataset: Dataset, slug: string): LoadedSeries | undefined {
  return dataset.series.find((s) => s.slug === slug);
}

export function getTrim(dataset: Dataset, id: string): LoadedTrim | undefined {
  return dataset.trims.find((t) => t.id === id);
}
