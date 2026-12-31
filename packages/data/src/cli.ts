#!/usr/bin/env node
import { loadDataset } from './loader.js';
import { loadReviewDataset, validateReviews } from './reviews.js';
import { validateDataset, coverageReport } from './validate.js';

const cmd = process.argv[2] ?? 'validate';
const dataset = loadDataset();

if (cmd === 'validate') {
  const reviewData = loadReviewDataset();
  const dataIssues = validateDataset(dataset.series);
  const reviewIssues = validateReviews(reviewData, new Set(dataset.series.map((s) => s.slug)));
  const issues = [...dataIssues, ...reviewIssues];
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  for (const i of issues) console.log(`${i.level === 'error' ? 'ERROR' : 'WARN '} [${i.file}] ${i.message}`);
  console.log(`\n车系 ${dataset.series.length} 个，配置 ${dataset.trims.length} 个；错误 ${errors.length}，警告 ${warnings.length}。`);
  const reviewCount = reviewData.seriesReviews.reduce((sum, sr) => sum + sr.reviews.length, 0);
  const reviewErrors = reviewIssues.filter((i) => i.level === 'error').length;
  const reviewWarnings = reviewIssues.filter((i) => i.level === 'warning').length;
  console.log(`车评人 ${reviewData.reviewers.length} 位，评测 ${reviewCount} 条；错误 ${reviewErrors}，警告 ${reviewWarnings}。`);
  if (errors.length > 0) process.exit(1);
} else if (cmd === 'coverage') {
  const rows = coverageReport(dataset);
  for (const r of rows) {
    console.log(`[${r.coverage}] ${r.series}: ${r.trims} 个配置，字段填充 ${r.filled}/${r.total}（${r.percent}%）`);
  }
  const total = rows.reduce((a, r) => ({ filled: a.filled + r.filled, total: a.total + r.total }), { filled: 0, total: 0 });
  console.log(`合计填充率 ${total.total ? Math.round((total.filled / total.total) * 1000) / 10 : 0}%`);
} else if (cmd === 'list') {
  for (const t of dataset.trims) {
    console.log(`${t.id}\t${t.brand} ${t.series} ${t.name}\t${t.specs.price} 万元`);
  }
} else {
  console.error(`未知命令: ${cmd}（可用: validate | coverage | list）`);
  process.exit(1);
}
