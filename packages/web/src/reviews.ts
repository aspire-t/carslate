import {
  buildSeriesReviewView,
  type ReviewDataset,
  type ReviewDimension,
  type SeriesRef,
  type SeriesReviewView,
} from '@carcompare/data';

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

export function renderReviewerViewsSection(view: SeriesReviewView): string {
  const groups = view.dimensions.filter((d) => d.points.length > 0);
  if (groups.length === 0) return '';

  const dimensions = groups
    .map((dimension) => {
      const cards = dimension.points
        .map((point) => {
          const timestamp = point.timestamp
            ? `<span class="review-timestamp">${esc(point.timestamp)}</span>`
            : '';
          return `<article class="review-card">
  <div class="review-meta">
    <span class="review-reviewer">${esc(point.reviewer.name)}</span>
    <span>${esc(point.platformLabel)}</span>
    <time datetime="${esc(point.publishedAt)}">${esc(point.publishedAt)}</time>
    ${timestamp}
  </div>
  <p class="review-summary">${esc(point.summary)}</p>
  <a class="review-source" href="${esc(point.url)}" target="_blank" rel="noopener noreferrer">${esc(point.title)} · 查看原文</a>
</article>`;
        })
        .join('\n');
      return `<div class="review-dimension">
  <h3>${esc(dimension.label)}</h3>
  <div class="review-cards">
${cards}
  </div>
</div>`;
    })
    .join('\n');

  return `<section id="reviewer-views" class="reviewer-views">
  <h2 class="section-title">车评人怎么看这辆车</h2>
  <p class="review-disclaimer">${esc(view.disclaimer)}</p>
  ${dimensions}
</section>`;
}

export function buildReviewIndex(
  seriesList: readonly SeriesRef[],
  reviewData: ReviewDataset,
  generatedAt: string
): {
  generatedAt: string;
  updatedAt: string;
  series: Array<{ slug: string; brand: string; series: string; dimensions: ReviewDimension[] }>;
} {
  const series = [] as Array<{ slug: string; brand: string; series: string; dimensions: ReviewDimension[] }>;
  for (const item of seriesList) {
    const seriesReviews = reviewData.seriesReviews.find((sr) => sr.seriesSlug === item.slug);
    if (!seriesReviews) continue;
    const view = buildSeriesReviewView(item, seriesReviews, reviewData.reviewers);
    const dimensions = view.dimensions
      .filter((d) => d.points.length > 0)
      .map((d) => d.key);
    if (dimensions.length === 0) continue;
    series.push({ slug: item.slug, brand: item.brand, series: item.series, dimensions });
  }
  return { generatedAt, updatedAt: generatedAt, series };
}
