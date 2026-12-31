import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REVIEW_DIMENSIONS,
  REVIEW_DISCLAIMER,
  REVIEW_USAGE,
  buildSeriesReviewView,
  findReviewerViews,
  loadDataset,
  loadReviewDataset,
  validateReviews,
  type ReviewDataset,
  type SeriesRef,
} from '@carcompare/data';

function validReviewData(): ReviewDataset {
  return {
    reviewers: [{ id: 'chenzhen', name: '陈震（萝卜报告）' }],
    seriesReviews: [
      {
        seriesSlug: 'test-car',
        reviews: [
          {
            id: 'test-car-1',
            reviewerId: 'chenzhen',
            platform: 'bilibili',
            title: '测试评测',
            url: 'https://example.com/v',
            publishedAt: '2026-11-20',
            type: 'video',
            points: [
              { dimension: 'space', summary: '该车评人认为后排空间充足。', timestamp: '12:30' },
            ],
          },
        ],
      },
    ],
  };
}

test('review 校验：合法数据无错误，非法字段逐项报错', () => {
  const valid = validReviewData();
  assert.deepEqual(validateReviews(valid, new Set(['test-car'])), []);

  const badReviewer = structuredClone(valid);
  badReviewer.seriesReviews[0].reviews[0].reviewerId = 'nobody';
  assert.match(
    validateReviews(badReviewer, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /reviewerId/
  );

  const badSlug = structuredClone(valid);
  badSlug.seriesReviews[0].seriesSlug = 'unknown-car';
  assert.match(
    validateReviews(badSlug, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /seriesSlug/
  );

  const badDimension = structuredClone(valid);
  (badDimension.seriesReviews[0].reviews[0].points[0] as any).dimension = 'warranty';
  assert.match(
    validateReviews(badDimension, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /dimension/
  );

  const badPlatform = structuredClone(valid);
  (badPlatform.seriesReviews[0].reviews[0] as any).platform = 'zhihu';
  assert.match(
    validateReviews(badPlatform, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /platform/
  );

  const badSummary = structuredClone(valid);
  badSummary.seriesReviews[0].reviews[0].points[0].summary = '空'.repeat(81);
  assert.match(
    validateReviews(badSummary, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /80/
  );

  const badTimestamp = structuredClone(valid);
  badTimestamp.seriesReviews[0].reviews[0].type = 'article';
  assert.match(
    validateReviews(badTimestamp, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /timestamp/
  );

  const emptyPoints = structuredClone(valid);
  emptyPoints.seriesReviews[0].reviews[0].points = [];
  assert.match(
    validateReviews(emptyPoints, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /points/
  );

  const noReviewers: ReviewDataset = { reviewers: [], seriesReviews: [] };
  assert.match(
    validateReviews(noReviewers, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /reviewers/
  );
});

test('review 校验：文件名与系列不一致、points 超过 4 条、非数组 points 与解析错误', () => {
  const valid = validReviewData();
  const mismatched = structuredClone(valid);
  mismatched.seriesReviews[0].fileName = 'other-car.yaml';
  assert.match(
    validateReviews(mismatched, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /文件名不一致/
  );

  const tooMany = structuredClone(valid);
  tooMany.seriesReviews[0].reviews[0].points = Array.from({ length: 5 }, () => ({
    dimension: 'space' as const,
    summary: '观点',
  }));
  assert.match(
    validateReviews(tooMany, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /不能超过 4 条/
  );

  const nonArray = structuredClone(valid);
  (nonArray.seriesReviews[0].reviews[0] as any).points = 'bad';
  assert.match(
    validateReviews(nonArray, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /points 不能为空/
  );
  const view = buildSeriesReviewView(
    { slug: 'test-car', brand: '测试', series: '车型' },
    nonArray.seriesReviews[0],
    nonArray.reviewers
  );
  assert.ok(view.dimensions.every((d) => d.points.length === 0));

  const loadError: ReviewDataset = {
    reviewers: valid.reviewers,
    seriesReviews: [{ seriesSlug: '', reviews: [], fileName: 'broken.yaml', loadError: 'YAML 解析失败: bad' }],
  };
  assert.match(
    validateReviews(loadError, new Set(['test-car'])).map((i) => i.message).join('\n'),
    /YAML 解析失败/
  );
});

test('review 视图：六维度固定顺序、按日期倒序、空维度存在', () => {
  const series: SeriesRef = { slug: 'test-car', brand: '测试', series: '车型' };
  const reviewers = [{ id: 'chenzhen', name: '陈震（萝卜报告）' }];
  const view = buildSeriesReviewView(
    series,
    {
      seriesSlug: 'test-car',
      reviews: [
        {
          id: 'review-old',
          reviewerId: 'chenzhen',
          platform: 'bilibili',
          title: '旧评测',
          url: 'https://example.com/old',
          publishedAt: '2026-11-01',
          type: 'video',
          points: [{ dimension: 'space', summary: '旧观点', timestamp: '01:02:03' }],
        },
        {
          id: 'review-new',
          reviewerId: 'chenzhen',
          platform: 'douyin',
          title: '新评测',
          url: 'https://example.com/new',
          publishedAt: '2026-12-01',
          type: 'video',
          points: [{ dimension: 'space', summary: '新观点', timestamp: '00:30' }],
        },
        {
          id: 'review-range',
          reviewerId: 'chenzhen',
          platform: 'weibo',
          title: '续航评测',
          url: 'https://example.com/range',
          publishedAt: '2026-11-15',
          type: 'article',
          points: [{ dimension: 'range', summary: '续航观点' }],
        },
      ],
    },
    reviewers
  );

  assert.deepEqual(
    view.dimensions.map((d) => d.key),
    REVIEW_DIMENSIONS
  );
  assert.equal(view.updatedAt, '2026-12-01');
  assert.equal(view.disclaimer, REVIEW_DISCLAIMER);
  const space = view.dimensions.find((d) => d.key === 'space')!;
  assert.deepEqual(
    space.points.map((p) => p.summary),
    ['新观点', '旧观点']
  );
  assert.equal(space.points[0].platformLabel, '抖音');
  assert.equal(space.points[0].reviewer.name, '陈震（萝卜报告）');
  assert.equal(space.points[0].timestamp, '00:30');
  const range = view.dimensions.find((d) => d.key === 'range')!;
  assert.equal(range.points[0].timestamp, undefined);

  const empty = buildSeriesReviewView(series, undefined, reviewers);
  assert.equal(empty.updatedAt, '');
  assert.deepEqual(
    empty.dimensions.map((d) => d.key),
    REVIEW_DIMENSIONS
  );
  assert.ok(empty.dimensions.every((d) => d.points.length === 0));
});

test('findReviewerViews：精确 slug、模糊多匹配、无匹配、无观点、维度过滤', () => {
  const seriesList: SeriesRef[] = [
    { slug: 'alpha-one', brand: '阿尔法', series: '一号' },
    { slug: 'alpha-two', brand: '阿尔法', series: '二号' },
    { slug: 'beta', brand: '贝塔', series: '新车' },
  ];
  const data: ReviewDataset = {
    reviewers: [{ id: 'chenzhen', name: '陈震（萝卜报告）' }],
    seriesReviews: [
      {
        seriesSlug: 'alpha-one',
        reviews: [
          {
            id: 'alpha-1',
            reviewerId: 'chenzhen',
            platform: 'bilibili',
            title: '评测',
            url: 'https://example.com/v',
            publishedAt: '2026-11-20',
            type: 'video',
            points: [
              { dimension: 'space', summary: '空间观点' },
              { dimension: 'range', summary: '续航观点' },
            ],
          },
        ],
      },
    ],
  };

  const exact = findReviewerViews(data, seriesList, 'alpha-one');
  assert.equal(exact.status, 'ok');
  assert.equal(exact.series?.slug, 'alpha-one');
  assert.equal(exact.dimensions?.length, 6);
  assert.equal(exact.usage, REVIEW_USAGE);
  assert.equal(exact.disclaimer, REVIEW_DISCLAIMER);

  const filtered = findReviewerViews(data, seriesList, '一号', 'space');
  assert.equal(filtered.status, 'ok');
  assert.deepEqual(
    filtered.dimensions?.map((d) => d.key),
    ['space']
  );
  assert.equal(filtered.dimensions?.[0].points.length, 1);

  const emptyDimension = findReviewerViews(data, seriesList, 'alpha-one', 'smart');
  assert.equal(emptyDimension.status, 'ok');
  assert.equal(emptyDimension.dimensions?.length, 1);
  assert.equal(emptyDimension.dimensions?.[0].points.length, 0);

  const ambiguous = findReviewerViews(data, seriesList, '阿尔法');
  assert.equal(ambiguous.status, 'ambiguous');
  assert.deepEqual(
    ambiguous.matches?.map((s) => s.slug),
    ['alpha-one', 'alpha-two']
  );

  const none = findReviewerViews(data, seriesList, '不存在的车');
  assert.equal(none.status, 'no_match');

  const noReviews = findReviewerViews(data, seriesList, 'beta');
  assert.equal(noReviews.status, 'no_reviews');
  assert.equal(noReviews.series?.slug, 'beta');
});

test('真实数据：首批 11 位车评人与现有车系 review 校验通过', () => {
  const seriesSlugs = new Set(loadDataset().series.map((s) => s.slug));
  const reviewData = loadReviewDataset();
  assert.deepEqual(validateReviews(reviewData, seriesSlugs).filter((i) => i.level === 'error'), []);
  assert.equal(reviewData.reviewers.length, 11);
  assert.ok(reviewData.seriesReviews.length >= 1);
  for (const sr of reviewData.seriesReviews) {
    assert.ok(seriesSlugs.has(sr.seriesSlug));
    assert.ok(sr.reviews.some((r) => r.points.length > 0));
  }
});
