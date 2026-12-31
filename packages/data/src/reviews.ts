import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { DATA_DIR } from './loader.js';
import {
  REVIEW_DIMENSION_LABELS,
  REVIEW_DIMENSIONS,
  REVIEW_PLATFORM_LABELS,
  REVIEW_PLATFORMS,
  type ReviewDataset,
  type ReviewDimension,
  type ReviewDimensionGroup,
  type Reviewer,
  type ReviewerViewsResult,
  type ReviewPlatform,
  type ReviewPointView,
  type ReviewValidationIssue,
  type SeriesRef,
  type SeriesReviewView,
  type SeriesReviews,
} from './review-types.js';

export const REVIEWERS_FILE = join(DATA_DIR, 'reviewers.yaml');
export const REVIEWS_DIR = join(DATA_DIR, 'reviews');

export const REVIEW_DISCLAIMER =
  '以下为车评人在其原评测中的观点转述，不代表车参立场；车参未做评分或筛选性排序，具体以原评测与实车为准。';

export const REVIEW_USAGE =
  '回答时必须逐条注明车评人、平台、发布日期并附原文链接；不得将这些观点汇总为车参的结论、评分或推荐，也不得替用户判断该信谁。';

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^(?:\d{1,2}:)?[0-5]\d:[0-5]\d$/;

function isValidDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function loadReviewDataset(
  reviewersFile: string = REVIEWERS_FILE,
  reviewsDir: string = REVIEWS_DIR
): ReviewDataset {
  let reviewers: ReviewDataset['reviewers'] = [];
  if (existsSync(reviewersFile)) {
    const parsed = parse(readFileSync(reviewersFile, 'utf8')) as { reviewers?: unknown } | null;
    if (parsed && Array.isArray(parsed.reviewers)) {
      reviewers = parsed.reviewers as ReviewDataset['reviewers'];
    }
  }

  const seriesReviews: SeriesReviews[] = [];
  if (existsSync(reviewsDir)) {
    const files = readdirSync(reviewsDir)
      .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
      .sort();
    for (const file of files) {
      try {
        const parsed = parse(readFileSync(join(reviewsDir, file), 'utf8')) as Partial<SeriesReviews> | null;
        seriesReviews.push({
          seriesSlug: parsed?.seriesSlug ?? '',
          reviews: Array.isArray(parsed?.reviews) ? parsed.reviews : [],
          fileName: file,
        });
      } catch (err) {
        seriesReviews.push({
          seriesSlug: '',
          reviews: [],
          fileName: file,
          loadError: `YAML 解析失败: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }

  return { reviewers, seriesReviews };
}

export function validateReviews(
  data: ReviewDataset,
  knownSeriesSlugs: ReadonlySet<string>
): ReviewValidationIssue[] {
  const issues: ReviewValidationIssue[] = [];
  const err = (file: string, message: string) =>
    issues.push({ file, level: 'error', message });

  const reviewers = Array.isArray(data.reviewers) ? data.reviewers : [];
  if (reviewers.length === 0) err('reviewers.yaml', 'reviewers 不能为空');

  const reviewerIds = new Set<string>();
  for (const reviewer of reviewers) {
    const rid = reviewer?.id;
    if (!rid || typeof rid !== 'string') {
      err('reviewers.yaml', `reviewer id 缺失: ${JSON.stringify(rid)}`);
      continue;
    }
    if (!ID_PATTERN.test(rid)) err('reviewers.yaml', `reviewer id 格式不合法: ${rid}`);
    if (reviewerIds.has(rid)) err('reviewers.yaml', `reviewer id 重复: ${rid}`);
    reviewerIds.add(rid);
    if (typeof reviewer.name !== 'string' || reviewer.name.trim() === '') {
      err('reviewers.yaml', `reviewer ${rid} 缺少 name`);
    }
  }

  const seenSeries = new Set<string>();
  const seenReviewIds = new Set<string>();
  const seriesReviews = Array.isArray(data.seriesReviews) ? data.seriesReviews : [];

  for (const sr of seriesReviews) {
    const slug = sr?.seriesSlug;
    const file = `reviews/${sr?.fileName || slug || '(unknown)'}`;
    if (sr?.loadError) {
      err(file, sr.loadError);
      continue;
    }
    if (!slug || typeof slug !== 'string') {
      err(file, 'seriesSlug 缺失');
      continue;
    }
    if (sr.fileName) {
      const base = sr.fileName.replace(/\.(?:yaml|yml)$/, '');
      if (base !== slug) {
        err(file, `seriesSlug 与文件名不一致: ${slug} ≠ ${base}`);
      }
    }
    if (!knownSeriesSlugs.has(slug)) err(file, `seriesSlug 不在已有车系中: ${slug}`);
    if (seenSeries.has(slug)) err(file, `seriesSlug 重复: ${slug}`);
    seenSeries.add(slug);

    const reviews = Array.isArray(sr.reviews) ? sr.reviews : [];
    if (reviews.length === 0) err(file, 'reviews 不能为空');

    for (const review of reviews) {
      const rid = review?.id || '(unknown)';
      if (typeof review?.id !== 'string' || !ID_PATTERN.test(review.id)) {
        err(file, `[${rid}] review id 不合法`);
      }
      if (typeof review?.id === 'string') {
        if (seenReviewIds.has(review.id)) err(file, `[${rid}] review id 重复`);
        seenReviewIds.add(review.id);
      }
      if (!reviewerIds.has(review?.reviewerId)) {
        err(file, `[${rid}] reviewerId 不存在: ${String(review?.reviewerId)}`);
      }
      if (!REVIEW_PLATFORMS.includes(review?.platform as ReviewPlatform)) {
        err(file, `[${rid}] platform 不合法: ${String(review?.platform)}`);
      }
      if (review?.type !== 'video' && review?.type !== 'article') {
        err(file, `[${rid}] type 不合法: ${String(review?.type)}`);
      }
      if (typeof review?.title !== 'string' || review.title.trim() === '') {
        err(file, `[${rid}] title 不能为空`);
      }
      if (typeof review?.url !== 'string' || !/^https?:\/\//.test(review.url)) {
        err(file, `[${rid}] url 不合法`);
      }
      if (typeof review?.publishedAt !== 'string' || !isValidDate(review.publishedAt)) {
        err(file, `[${rid}] publishedAt 不合法: ${String(review?.publishedAt)}`);
      }
      const points = Array.isArray(review?.points) ? review.points : [];
      if (points.length === 0) err(file, `[${rid}] points 不能为空`);
      else if (points.length > 4) err(file, `[${rid}] points 不能超过 4 条`);

      for (const point of points) {
        if (!REVIEW_DIMENSIONS.includes(point?.dimension as ReviewDimension)) {
          err(file, `[${rid}] dimension 不合法: ${String(point?.dimension)}`);
        }
        const summary = typeof point?.summary === 'string' ? point.summary.trim() : '';
        if (summary === '') {
          err(file, `[${rid}] summary 不能为空`);
        } else if ([...summary].length > 80) {
          err(file, `[${rid}] summary 超过 80 字`);
        }
        if (point?.timestamp !== undefined) {
          if (review?.type !== 'video') {
            err(file, `[${rid}] timestamp 只能用于 video`);
          }
          if (typeof point.timestamp !== 'string' || !TIMESTAMP.test(point.timestamp)) {
            err(file, `[${rid}] timestamp 格式不合法: ${String(point.timestamp)}`);
          }
        }
      }
    }
  }

  return issues;
}

export function buildSeriesReviewView(
  series: SeriesRef,
  seriesReviews: SeriesReviews | undefined,
  reviewers: readonly Reviewer[] = []
): SeriesReviewView {
  const reviewerNames = new Map(reviewers.map((r) => [r.id, r.name]));
  const reviews = seriesReviews?.reviews ?? [];

  const updatedAt = reviews.reduce<string>(
    (latest, r) => (r.publishedAt > latest ? r.publishedAt : latest),
    ''
  );

  const dimensions: ReviewDimensionGroup[] = REVIEW_DIMENSIONS.map((key) => {
    const entries: Array<{ view: ReviewPointView; reviewId: string }> = [];
    for (const review of reviews) {
      const points = Array.isArray(review.points) ? review.points : [];
      for (const point of points) {
        if (point.dimension !== key) continue;
        entries.push({
          reviewId: review.id,
          view: {
            reviewer: { id: review.reviewerId, name: reviewerNames.get(review.reviewerId) ?? review.reviewerId },
            platform: review.platform,
            platformLabel: REVIEW_PLATFORM_LABELS[review.platform] ?? review.platform,
            title: review.title,
            url: review.url,
            publishedAt: review.publishedAt,
            type: review.type,
            summary: point.summary,
            ...(point.timestamp !== undefined ? { timestamp: point.timestamp } : {}),
          },
        });
      }
    }
    entries.sort(
      (a, b) =>
        b.view.publishedAt.localeCompare(a.view.publishedAt) ||
        a.view.reviewer.id.localeCompare(b.view.reviewer.id) ||
        a.reviewId.localeCompare(b.reviewId)
    );
    return {
      key,
      label: REVIEW_DIMENSION_LABELS[key],
      points: entries.map((e) => e.view),
    };
  });

  return { series, updatedAt, disclaimer: REVIEW_DISCLAIMER, dimensions };
}

export function findReviewerViews(
  data: ReviewDataset,
  seriesList: readonly SeriesRef[],
  query: string,
  dimension?: ReviewDimension
): ReviewerViewsResult {
  const trimmed = query.trim();
  const q = trimmed.toLowerCase().replace(/\s+/g, '');
  if (!q) {
    return { status: 'no_match', query, disclaimer: REVIEW_DISCLAIMER };
  }

  const exact = seriesList.find((s) => s.slug.toLowerCase() === q);
  const matches = exact
    ? [exact]
    : seriesList.filter((s) => {
        const full = `${s.brand}${s.series}`.toLowerCase().replace(/\s+/g, '');
        const short = s.series.toLowerCase().replace(/\s+/g, '');
        return full.includes(q) || short.includes(q);
      });

  if (matches.length === 0) {
    return { status: 'no_match', query, disclaimer: REVIEW_DISCLAIMER };
  }
  if (matches.length > 1) {
    return { status: 'ambiguous', query, matches, disclaimer: REVIEW_DISCLAIMER };
  }

  const target = matches[0];
  const seriesReviews = data.seriesReviews.find((sr) => sr.seriesSlug === target.slug);
  if (!seriesReviews) {
    return { status: 'no_reviews', query, series: target, disclaimer: REVIEW_DISCLAIMER };
  }

  const view = buildSeriesReviewView(target, seriesReviews, data.reviewers);

  if (!view.dimensions.some((d) => d.points.length > 0)) {
    return { status: 'no_reviews', query, series: target, disclaimer: REVIEW_DISCLAIMER };
  }

  const validDimension =
    dimension && REVIEW_DIMENSIONS.includes(dimension) ? dimension : undefined;
  const dimensions = validDimension
    ? view.dimensions.filter((d) => d.key === validDimension)
    : view.dimensions;

  return {
    status: 'ok',
    query,
    series: target,
    dimensions,
    disclaimer: REVIEW_DISCLAIMER,
    usage: REVIEW_USAGE,
  };
}
