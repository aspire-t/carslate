import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Top20Series {
  name: string;
  brand: string;
  slugHint: string;
  monthsInTop20: number;
  maxMonthlySales: number;
  inTop20: boolean;
  inFullTier: boolean;
}

interface Top20File {
  period: string;
  rule: string;
  series: Top20Series[];
}

const top20Path = fileURLToPath(new URL('../internal/sales/top20-series-2026.json', import.meta.url));
const top20 = JSON.parse(readFileSync(top20Path, 'utf8')) as Top20File;
const series = top20.series;

test('内部选品清单：2026-01..2026-11 并集共 58 个车系', () => {
  assert.equal(top20.period, '2026-01..2026-11');
  assert.equal(
    top20.rule,
    '每月指导价区间与15-30万有交集的车型取销量Top20，按月数降序、并列按单月最高销量降序'
  );
  assert.equal(series.length, 58);
  assert.equal(new Set(series.map((s) => `${s.brand}|${s.name}`)).size, 58, '车系不应重复');
  assert.equal(new Set(series.map((s) => s.slugHint)).size, 58, 'slugHint 不应重复');
  for (const item of series) {
    assert.match(item.slugHint, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${item.name} 的 slugHint 应为小写连字符`);
    assert.ok(item.monthsInTop20 >= 1 && item.monthsInTop20 <= 11);
    assert.ok(item.maxMonthlySales > 0);
  }
});

test('内部选品清单：恰好 20 个车系为 full 档（inFullTier / inTop20）', () => {
  const fullTier = series.filter((s) => s.inFullTier);
  const top20Flag = series.filter((s) => s.inTop20);
  assert.equal(fullTier.length, 20);
  assert.equal(top20Flag.length, 20);
  assert.deepEqual(
    fullTier.map((s) => s.slugHint),
    top20Flag.map((s) => s.slugHint),
    'inFullTier 与 inTop20 应为同一批前 20 名车系'
  );
  // 前 20 个（清单顺序）均标记，其余不标记
  assert.ok(series.slice(0, 20).every((s) => s.inFullTier && s.inTop20));
  assert.ok(series.slice(20).every((s) => !s.inFullTier && !s.inTop20));
});

test('内部选品清单：排序与设计数字一致（前 19 个 ≥5 个月，第 20 名来自 4 个月组）', () => {
  for (let i = 1; i < series.length; i += 1) {
    const prev = series[i - 1];
    const curr = series[i];
    assert.ok(
      prev.monthsInTop20 > curr.monthsInTop20 ||
        (prev.monthsInTop20 === curr.monthsInTop20 && prev.maxMonthlySales >= curr.maxMonthlySales),
      `第 ${i} 与第 ${i + 1} 项未按“月数降序、单月最高销量降序”排列`
    );
  }
  assert.equal(series.slice(0, 19).filter((s) => s.monthsInTop20 >= 5).length, 19);
  const twentieth = series[19];
  assert.equal(twentieth.monthsInTop20, 4);
  const fourMonthGroup = series.filter((s) => s.monthsInTop20 === 4);
  assert.ok(fourMonthGroup.length > 0);
  assert.equal(
    twentieth.maxMonthlySales,
    Math.max(...fourMonthGroup.map((s) => s.maxMonthlySales)),
    '第 20 名应为 4 个月组中单月最高销量最高的车系'
  );
});

test('内部选品清单：包含现有样板 Model Y / 理想 L6 / 小米 YU7，不含额外保留的乐道 L60 / 小鹏 G6', () => {
  const has = (brand: string, name: string) => series.some((s) => s.brand === brand && s.name === name);
  assert.ok(has('特斯拉', 'Model Y'));
  assert.ok(has('理想汽车', '理想L6'));
  assert.ok(has('小米汽车', '小米YU7'));
  assert.ok(!series.some((s) => s.brand === '乐道' && s.name.includes('L60')));
  assert.ok(!series.some((s) => s.brand === '小鹏汽车' && s.name.includes('G6')));
});

test('公开产物 packages/web/dist 不含 internal/ 或内部销量/媒体标识', () => {
  const dist = fileURLToPath(new URL('../packages/web/dist', import.meta.url));
  assert.equal(existsSync(join(dist, 'internal')), false, 'dist 下不应存在 internal 目录');

  if (!existsSync(dist)) return; // 未构建时没有可扫描的产物

  const textExtensions = new Set(['.html', '.json', '.xml', '.js', '.css', '.txt', '.md', '.svg', '.map']);
  const forbidden = ['internal/sales', 'dongchedi', 'autohome', 'top20-series-2026'];
  const leaks: string[] = [];

  const walk = (dir: string, relative: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase().includes('internal')) leaks.push(`${rel} (目录)`);
        walk(full, rel);
        continue;
      }
      if (entry.name.toLowerCase().includes('internal')) leaks.push(`${rel} (文件)`);
      if (!textExtensions.has(extname(entry.name).toLowerCase())) continue;
      const content = readFileSync(full, 'utf8').toLowerCase();
      for (const token of forbidden) {
        if (content.includes(token)) leaks.push(`${rel} 包含 "${token}"`);
      }
    }
  };
  walk(dist, '');
  assert.deepEqual(leaks, [], `公开产物发现内部数据/来源泄漏: ${leaks.join('; ')}`);
});
