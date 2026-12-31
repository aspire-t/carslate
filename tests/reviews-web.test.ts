import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REVIEW_DISCLAIMER,
  REVIEW_DIMENSIONS,
  buildSeriesReviewView,
  type ReviewDataset,
  type SeriesRef,
} from '@carcompare/data';
import { buildReviewIndex, renderReviewerViewsSection } from '../packages/web/src/reviews';

const series: SeriesRef = { slug: 'test-car', brand: '测试品牌', series: '测试车型' };
const reviewers = [
  { id: 'chenzhen', name: '陈震（萝卜报告）' },
  { id: 'yyp', name: '颜宇鹏 YYP（大家车言论）' },
];

function fixtureView() {
  const data: ReviewDataset = {
    reviewers,
    seriesReviews: [
      {
        seriesSlug: 'test-car',
        reviews: [
          {
            id: 'review-1',
            reviewerId: 'chenzhen',
            platform: 'bilibili',
            title: '测试评测 <A&B>',
            url: 'https://example.com/v?a=1&b=2',
            publishedAt: '2026-11-20',
            type: 'video',
            points: [
              { dimension: 'space', summary: '后排空间充足。', timestamp: '12:30' },
            ],
          },
        ],
      },
    ],
  };
  return buildSeriesReviewView(series, data.seriesReviews[0], reviewers);
}

test('renderReviewerViewsSection：按维度渲染、含原文链接与时间点、无倾向性标记', () => {
  const html = renderReviewerViewsSection(fixtureView());
  assert.ok(html.includes('id="reviewer-views"'));
  assert.ok(html.includes('车评人怎么看这辆车'));
  assert.ok(html.includes(REVIEW_DISCLAIMER));
  assert.ok(html.includes('空间'));
  assert.ok(!html.includes('续航补能'));
  assert.ok(html.includes('陈震（萝卜报告）'));
  assert.ok(html.includes('B站'));
  assert.ok(html.includes('2026-11-20'));
  assert.ok(html.includes('测试评测 &lt;A&amp;B&gt;'));
  assert.ok(html.includes('后排空间充足。'));
  assert.ok(html.includes('12:30'));
  assert.ok(html.includes('href="https://example.com/v?a=1&amp;b=2"'));
  assert.ok(html.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(!html.includes('★'));
  assert.ok(!html.includes('review-rating'));
  assert.ok(!html.includes('review-score'));
  assert.ok(!html.includes('推荐买'));
});

test('renderReviewerViewsSection：空观点返回空字符串', () => {
  const empty = buildSeriesReviewView(series, undefined, reviewers);
  assert.equal(renderReviewerViewsSection(empty), '');
});

test('buildReviewIndex：只列有观点车系，按数据集顺序，维度固定顺序', () => {
  const list: SeriesRef[] = [
    { slug: 'first', brand: '一号', series: '甲' },
    { slug: 'second', brand: '二号', series: '乙' },
    { slug: 'third', brand: '三号', series: '丙' },
  ];
  const data: ReviewDataset = {
    reviewers,
    seriesReviews: [
      {
        seriesSlug: 'third',
        reviews: [
          {
            id: 'third-1',
            reviewerId: 'yyp',
            platform: 'douyin',
            title: '第三车评测',
            url: 'https://example.com/3',
            publishedAt: '2026-12-02',
            type: 'video',
            points: [
              { dimension: 'power', summary: '动力观点。' },
              { dimension: 'space', summary: '空间观点。' },
            ],
          },
        ],
      },
      {
        seriesSlug: 'first',
        reviews: [
          {
            id: 'first-1',
            reviewerId: 'chenzhen',
            platform: 'weibo',
            title: '第一车评测',
            url: 'https://example.com/1',
            publishedAt: '2026-12-01',
            type: 'article',
            points: [{ dimension: 'smart', summary: '智驾观点。' }],
          },
        ],
      },
    ],
  };
  const index = buildReviewIndex(list, data, '2026-12-31');
  assert.equal(index.generatedAt, '2026-12-31');
  assert.equal(index.updatedAt, '2026-12-31');
  assert.deepEqual(index.series.map((s) => s.slug), ['first', 'third']);
  assert.deepEqual(index.series[0].dimensions, ['smart']);
  assert.deepEqual(index.series[1].dimensions, ['space', 'power']);
  assert.ok(index.series.every((s) => s.dimensions.every((d) => REVIEW_DIMENSIONS.includes(d))));
});
