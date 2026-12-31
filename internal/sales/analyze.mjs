#!/usr/bin/env node
/**
 * 内部销量选品分析脚本。
 *
 * 输入：同目录 sales-raw-2026.json（2026-01..2026-11 每月懂车帝新能源排行原始记录，
 *       新能源类型 1–4 合并后按 series_id 去重）。
 * 输出：同目录 top20-series-2026.json（纳入数据扩容的 58 个车系并集与分层标记）。
 *
 * 仅用于内部选品：不得在站点/公开 API/MCP 构建中执行或导入，不得把销量数字写入公开产物。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW_PATH = join(HERE, 'sales-raw-2026.json');
const OUT_PATH = join(HERE, 'top20-series-2026.json');

const RULE =
  '每月指导价区间与15-30万有交集的车型取销量Top20，按月数降序、并列按单月最高销量降序';
const TOP_N_PER_MONTH = 20;
const TOP_N_SERIES = 20;
const PRICE_FLOOR = 15; // 万元
const PRICE_CEILING = 30; // 万元

/**
 * slugHint 仅辅助在 data/series/ 下建立文件；按 `${brand}|${series}` 预置，保证重跑结果稳定。
 * 已有样板沿用现有 slug（tesla-model-y / li-l6 / xiaomi-yu7），其余按小写连字符命名。
 */
const SLUG_HINTS = new Map([
  ['特斯拉|Model Y', 'tesla-model-y'],
  ['小米汽车|小米YU7', 'xiaomi-yu7'],
  ['方程豹|钛7 PHEV', 'fangchengbao-tai7-phev'],
  ['比亚迪|海狮06EV', 'byd-haishi-06ev'],
  ['理想汽车|理想i6', 'li-i6'],
  ['小米汽车|小米SU7', 'xiaomi-su7'],
  ['小鹏汽车|小鹏MONA M03', 'xpeng-mona-m03'],
  ['特斯拉|Model 3', 'tesla-model-3'],
  ['理想汽车|理想L6', 'li-l6'],
  ['比亚迪|宋Ultra EV', 'byd-song-ultra-ev'],
  ['长安启源|长安启源A06', 'changan-qiyuan-a06'],
  ['AITO问界|问界M7', 'aito-m7'],
  ['AITO问界|问界M6', 'aito-m6'],
  ['方程豹|钛7 EV', 'fangchengbao-tai7-ev'],
  ['firefly萤火虫|firefly萤火虫', 'firefly'],
  ['深蓝汽车|深蓝L06', 'deepal-l06'],
  ['零跑汽车|零跑C11', 'leapmotor-c11'],
  ['吉利银河|银河E5', 'geely-galaxy-e5'],
  ['魏牌|高山 PHEV', 'wey-gaoshan-phev'],
  ['哈弗|长城H10', 'haval-h10'],
  ['小鹏汽车|小鹏MONA L03', 'xpeng-mona-l03'],
  ['比亚迪|大唐EV', 'byd-datang-ev'],
  ['零跑汽车|零跑D19', 'leapmotor-d19'],
  ['比亚迪|宋Ultra DM', 'byd-song-ultra-dm'],
  ['极氪|ZEEKR 7X', 'zeekr-7x'],
  ['小米汽车|小米澎程N70', 'xiaomi-pengcheng-n70'],
  ['MG|MG 07 EV', 'mg-07-ev'],
  ['哈弗|哈弗猛龙PHEV', 'haval-menglong-phev'],
  ['华境|华境S', 'huajing-s'],
  ['小鹏汽车|小鹏GX', 'xpeng-gx'],
  ['方程豹|钛3', 'fangchengbao-tai3'],
  ['比亚迪|宋L DM', 'byd-song-l-dm'],
  ['小米汽车|小米澎程N90', 'xiaomi-pengcheng-n90'],
  ['大众|ID.AURA T6', 'vw-id-aura-t6'],
  ['吉利银河|银河TT', 'geely-galaxy-tt'],
  ['长安启源|长安启源Q06', 'changan-qiyuan-q06'],
  ['ARCFOX极狐|极狐 阿尔法T7', 'arcfox-alpha-t7'],
  ['极氪|ZEEKR 007GT', 'zeekr-007gt'],
  ['吉利银河|银河M9', 'geely-galaxy-m9'],
  ['比亚迪|海狮06DM', 'byd-haishi-06dm'],
  ['尚界|尚界Z7', 'shangjie-z7'],
  ['尚界|尚界H5', 'shangjie-h5'],
  ['吉利银河|银河星耀8 PHEV', 'geely-galaxy-xingyao-8-phev'],
  ['小鹏汽车|小鹏MONA L05', 'xpeng-mona-l05'],
  ['别克|别克至境E7', 'buick-zhijing-e7'],
  ['比亚迪|海豹06EV', 'byd-haibao-06ev'],
  ['比亚迪|海豹08EV', 'byd-haibao-08ev'],
  ['零跑汽车|零跑C16', 'leapmotor-c16'],
  ['领克|领克07GT', 'lynk-co-07gt'],
  ['ARCFOX极狐|极狐 阿尔法S5', 'arcfox-alpha-s5'],
  ['深蓝汽车|深蓝S07', 'deepal-s07'],
  ['乐道|乐道L80', 'onvo-l80'],
  ['比亚迪|秦PLUS EV', 'byd-qin-plus-ev'],
  ['领克|领克08 EM-P', 'lynk-co-08-em-p'],
  ['智界|智界R7', 'luxeed-r7'],
  ['红旗|红旗HS6 PHEV', 'hongqi-hs6-phev'],
  ['岚图|岚图FREE', 'voyah-free'],
  ['极氪|ZEEKR 001', 'zeekr-001'],
]);

function overlapWithPriceWindow(record) {
  return (
    typeof record.min_price === 'number' &&
    typeof record.max_price === 'number' &&
    record.min_price <= PRICE_CEILING &&
    record.max_price >= PRICE_FLOOR
  );
}

function fallbackSlug(brand, name, seriesId) {
  const ascii = `${brand} ${name}`
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || `series-${seriesId}`;
}

function formatPeriod(months) {
  const first = months[0];
  const last = months[months.length - 1];
  return `${first.slice(0, 4)}-${first.slice(4)}..${last.slice(0, 4)}-${last.slice(4)}`;
}

function main() {
  const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8'));
  const months = Object.keys(raw)
    .filter((key) => /^\d{6}$/.test(key))
    .sort();
  if (months.length === 0) throw new Error('sales-raw-2026.json 中没有月份数据');

  /** @type {Map<number, {seriesId: number, name: string, brand: string, monthsInTop20: number, maxMonthlySales: number}>} */
  const union = new Map();

  for (const month of months) {
    const list = Array.isArray(raw[month]) ? raw[month] : [];
    const eligible = list
      .filter(overlapWithPriceWindow)
      .sort((a, b) => b.count - a.count || a.series_id - b.series_id);
    const top = eligible.slice(0, TOP_N_PER_MONTH);

    // 同月同一车系只计一次（原始数据已按 series_id 去重，这里做防御）。
    const seen = new Set();
    for (const record of top) {
      if (seen.has(record.series_id)) continue;
      seen.add(record.series_id);
      const prev = union.get(record.series_id);
      if (prev) {
        prev.monthsInTop20 += 1;
        prev.maxMonthlySales = Math.max(prev.maxMonthlySales, record.count);
      } else {
        union.set(record.series_id, {
          seriesId: record.series_id,
          name: record.series_name,
          brand: record.brand_name,
          monthsInTop20: 1,
          maxMonthlySales: record.count,
        });
      }
    }
  }

  const sorted = [...union.values()].sort(
    (a, b) =>
      b.monthsInTop20 - a.monthsInTop20 ||
      b.maxMonthlySales - a.maxMonthlySales ||
      a.seriesId - b.seriesId
  );

  const usedSlugs = new Set();
  const series = sorted.map((entry, index) => {
    const key = `${entry.brand}|${entry.name}`;
    let slugHint =
      SLUG_HINTS.get(key) ?? fallbackSlug(entry.brand, entry.name, entry.seriesId);
    if (usedSlugs.has(slugHint)) slugHint = `${slugHint}-${entry.seriesId}`;
    usedSlugs.add(slugHint);
    return {
      name: entry.name,
      brand: entry.brand,
      slugHint,
      monthsInTop20: entry.monthsInTop20,
      maxMonthlySales: entry.maxMonthlySales,
      inTop20: index < TOP_N_SERIES,
      inFullTier: index < TOP_N_SERIES,
    };
  });

  const output = {
    period: formatPeriod(months),
    rule: RULE,
    series,
  };
  writeFileSync(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`);

  const fullTier = series.filter((item) => item.inFullTier);
  const firstNineteen = series.slice(0, TOP_N_SERIES - 1);
  console.log(`${output.period}: ${months.length} 个月，共 ${series.length} 个车系`);
  console.log(`前 19 个车系均 >=5 个月: ${firstNineteen.every((item) => item.monthsInTop20 >= 5)}`);
  console.log(
    `第 20 名: ${series[TOP_N_SERIES - 1]?.brand ?? ''} ${series[TOP_N_SERIES - 1]?.name ?? ''} ` +
      `(${series[TOP_N_SERIES - 1]?.monthsInTop20 ?? 0} 个月, 单月最高 ${series[TOP_N_SERIES - 1]?.maxMonthlySales ?? 0})`
  );
  console.log(`full 档车系: ${fullTier.length} 个`);
  console.log('');
  series.forEach((item, index) => {
    console.log(
      `${index + 1}. ${item.brand} ${item.name} (${item.slugHint}) months=${item.monthsInTop20} max=${item.maxMonthlySales}${item.inFullTier ? ' [full]' : ''}`
    );
  });
}

main();
