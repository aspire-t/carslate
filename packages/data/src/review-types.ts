export type ReviewDimension = 'space' | 'range' | 'smart' | 'comfort' | 'power' | 'other';

export type ReviewPlatform =
  | 'bilibili'
  | 'douyin'
  | 'weibo'
  | 'xiaohongshu'
  | 'dongchedi'
  | 'autohome'
  | 'other';

export type ReviewType = 'video' | 'article';

export const REVIEW_DIMENSIONS: readonly ReviewDimension[] = [
  'space',
  'range',
  'smart',
  'comfort',
  'power',
  'other',
];

export const REVIEW_DIMENSION_LABELS: Record<ReviewDimension, string> = {
  space: '空间',
  range: '续航补能',
  smart: '智驾',
  comfort: '舒适座舱',
  power: '动力驾驶',
  other: '其他',
};

export const REVIEW_PLATFORMS: readonly ReviewPlatform[] = [
  'bilibili',
  'douyin',
  'weibo',
  'xiaohongshu',
  'dongchedi',
  'autohome',
  'other',
];

export const REVIEW_PLATFORM_LABELS: Record<ReviewPlatform, string> = {
  bilibili: 'B站',
  douyin: '抖音',
  weibo: '微博',
  xiaohongshu: '小红书',
  dongchedi: '懂车帝',
  autohome: '汽车之家',
  other: '其他',
};

export interface Reviewer {
  id: string;
  name: string;
}

export interface ReviewPoint {
  dimension: ReviewDimension;
  summary: string;
  timestamp?: string;
}

export interface Review {
  id: string;
  reviewerId: string;
  platform: ReviewPlatform;
  title: string;
  url: string;
  publishedAt: string;
  type: ReviewType;
  points: ReviewPoint[];
}

export interface SeriesReviews {
  seriesSlug: string;
  reviews: Review[];
  /** 加载时记录来源文件名，用于校验 seriesSlug 与文件名一致 */
  fileName?: string;
  /** YAML 解析失败等加载阶段错误 */
  loadError?: string;
}

export interface ReviewDataset {
  reviewers: Reviewer[];
  seriesReviews: SeriesReviews[];
}

export interface ReviewValidationIssue {
  file: string;
  level: 'error' | 'warning';
  message: string;
}

export interface SeriesRef {
  slug: string;
  brand: string;
  series: string;
}

export interface ReviewPointView {
  reviewer: { id: string; name: string };
  platform: ReviewPlatform;
  platformLabel: string;
  title: string;
  url: string;
  publishedAt: string;
  type: ReviewType;
  summary: string;
  timestamp?: string;
}

export interface ReviewDimensionGroup {
  key: ReviewDimension;
  label: string;
  points: ReviewPointView[];
}

export interface SeriesReviewView {
  series: SeriesRef;
  updatedAt: string;
  disclaimer: string;
  dimensions: ReviewDimensionGroup[];
}

export interface ReviewerViewsResult {
  status: 'ok' | 'no_match' | 'ambiguous' | 'no_reviews';
  query: string;
  matches?: SeriesRef[];
  series?: SeriesRef;
  dimensions?: ReviewDimensionGroup[];
  disclaimer: string;
  usage?: string;
}
