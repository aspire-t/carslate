import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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
  const forbidden = ['internal/sales', 'top20-series-2026'];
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

test('参数 JSON 不得包含第三方车评平台来源', () => {
  const dist = fileURLToPath(new URL('../packages/web/dist', import.meta.url));
  if (!existsSync(dist)) return;

  const tokens = ['dongchedi', 'autohome', 'autohome.com.cn', 'dongchedi.com'];
  const leaks: string[] = [];
  const checkFile = (full: string, rel: string) => {
    const content = readFileSync(full, 'utf8').toLowerCase();
    for (const token of tokens) {
      if (content.includes(token)) leaks.push(`${rel} 包含 "${token}"`);
    }
  };
  const walkJson = (dir: string, relative: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = `${relative}/${entry.name}`;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walkJson(full, rel);
      else if (entry.name.endsWith('.json')) checkFile(full, rel);
    }
  };

  for (const file of ['api/cars.json', 'api/trims.json']) {
    const full = join(dist, file);
    if (existsSync(full)) checkFile(full, file);
  }
  walkJson(join(dist, 'api', 'series'), 'api/series');
  walkJson(join(dist, 'api', 'compare'), 'api/compare');

  assert.deepEqual(leaks, [], `参数 JSON 发现第三方平台来源: ${leaks.join('; ')}`);
});

interface FetchRankModule {
  assertRankPayload: (payload: unknown) => { list: unknown[]; paging: Record<string, unknown> };
  run: (options?: Record<string, unknown>) => Promise<Record<string, unknown[]>>;
}

async function loadFetchRank(): Promise<FetchRankModule> {
  // @ts-ignore 内部 .mjs 工具脚本没有类型声明
  return (await import('../internal/sales/fetch-rank.mjs')) as FetchRankModule;
}

function jsonResponse(payload: unknown): unknown {
  return { ok: true, status: 200, json: async () => payload };
}

function rankResponse(records: unknown[], hasMore: boolean): unknown {
  return jsonResponse({
    status: 0,
    message: 'success',
    data: {
      list: records,
      paging: { count: records.length, has_more: hasMore, offset: 0, total: 0 },
    },
  });
}

function fakeMonthRecords(energyType: number): Array<Record<string, unknown>> {
  return [
    {
      series_id: energyType,
      series_name: `测试${energyType}`,
      brand_name: '测试',
      count: 100 + energyType,
      min_price: 20,
      max_price: 25,
    },
  ];
}

test('fetch-rank 响应校验：拒绝 API 错误码与缺少 data.list / data.paging 的载荷', async () => {
  const { assertRankPayload } = await loadFetchRank();
  assert.doesNotThrow(() =>
    assertRankPayload({ status: 0, message: 'success', data: { list: [], paging: { has_more: false } } })
  );
  assert.throws(() => assertRankPayload(null), /JSON 对象/);
  assert.throws(
    () => assertRankPayload({ status: 4001, message: '风控拦截', data: { list: [], paging: {} } }),
    /错误码/
  );
  assert.throws(() => assertRankPayload({ status: 0, data: { paging: {} } }), /data\.list/);
  assert.throws(() => assertRankPayload({ status: 0, data: { list: [] } }), /data\.paging/);
});

test('fetch-rank 失败保护：错误载荷 / 0 条记录 / 分页上限均抛错且不覆盖已有文件', async () => {
  const { run } = await loadFetchRank();
  const dir = mkdtempSync(join(tmpdir(), 'carcompare-fetch-rank-'));
  try {
    const rawPath = join(dir, 'sales-raw-2026.json');
    const original = '{"keep":"original"}\n';

    // 1) HTTP 200 但返回 API 错误码
    writeFileSync(rawPath, original);
    await assert.rejects(
      run({
        rawPath,
        months: ['202601'],
        attempts: 1,
        log: () => {},
        fetchImpl: async () => jsonResponse({ status: 4001, message: '风控拦截' }),
      }),
      /错误码/
    );
    assert.equal(readFileSync(rawPath, 'utf8'), original);

    // 2) 某个能源类型返回 0 条记录
    writeFileSync(rawPath, original);
    await assert.rejects(
      run({
        rawPath,
        months: ['202601'],
        attempts: 1,
        log: () => {},
        fetchImpl: async (url: string) => {
          const energy = Number(new URL(url).searchParams.get('new_energy_type'));
          return rankResponse(energy === 2 ? [] : fakeMonthRecords(energy), false);
        },
      }),
      /0 条记录/
    );
    assert.equal(readFileSync(rawPath, 'utf8'), original);

    // 3) 达到分页上限（has_more 始终为 true）
    writeFileSync(rawPath, original);
    await assert.rejects(
      run({
        rawPath,
        months: ['202601'],
        attempts: 1,
        maxPages: 2,
        log: () => {},
        fetchImpl: async (url: string) => {
          const energy = Number(new URL(url).searchParams.get('new_energy_type'));
          return rankResponse(fakeMonthRecords(energy), true);
        },
      }),
      /分页上限/
    );
    assert.equal(readFileSync(rawPath, 'utf8'), original);

    // 4) 全部月份成功后才原子覆盖，且不残留临时文件
    await run({
      rawPath,
      months: ['202601', '202602'],
      attempts: 1,
      log: () => {},
      fetchImpl: async (url: string) => {
        const u = new URL(url);
        const energy = Number(u.searchParams.get('new_energy_type'));
        return rankResponse(fakeMonthRecords(energy), false);
      },
    });
    const written = JSON.parse(readFileSync(rawPath, 'utf8')) as Record<string, unknown[]>;
    assert.deepEqual(Object.keys(written), ['202601', '202602']);
    assert.equal(written['202601'].length, 4);
    assert.equal(written['202602'].length, 4);
    assert.equal(readdirSync(dir).filter((name) => name.endsWith('.tmp')).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
