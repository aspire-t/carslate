#!/usr/bin/env node
import { loadDataset } from './loader.js';
import { validateDataset, coverageReport } from './validate.js';

const cmd = process.argv[2] ?? 'validate';
const dataset = loadDataset();

if (cmd === 'validate') {
  const issues = validateDataset(dataset.series);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  for (const i of issues) console.log(`${i.level === 'error' ? 'ERROR' : 'WARN '} [${i.file}] ${i.message}`);
  console.log(`\n车系 ${dataset.series.length} 个，配置 ${dataset.trims.length} 个；错误 ${errors.length}，警告 ${warnings.length}。`);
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
