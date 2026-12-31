import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadDataset,
  validateDataset,
  compareTrims,
  formatValue,
  filterCars,
  buildIndex,
  getTrim,
  FIELDS,
  FIELD_MAP,
  CORE_FIELD_KEYS,
  requiredFields,
} from '@carcompare/data';
import type { SpecValue } from '@carcompare/data';

const dataset = loadDataset();

function coreSpecs(): Record<string, SpecValue> {
  return {
    price: 20,
    level: 'midsize',
    bodyType: 'suv',
    energyType: 'bev',
    seats: 5,
    year: 2025,
    length: 4800,
    width: 1920,
    height: 1600,
    wheelbase: 2900,
    batteryCapacity: 80,
    batteryType: 'lfp',
    cltcRange: 600,
    motorPower: 220,
    zeroTo100: 6,
    driveType: 'rwd',
    heatPump: true,
  };
}

test('分层校验：core 缺扩展字段通过，full 缺任意字段报错', () => {
  const base = {
    brand: '测试',
    series: '测试车',
    slug: 'test-car',
    sources: [
      { id: 's1', type: 'official', title: '官网', url: 'https://example.com', retrievedAt: '2026-12-01' },
    ],
    trims: [{ id: 'test-car-pro', name: 'Pro', sourceIds: ['s1'], specs: coreSpecs() }],
  };
  assert.deepEqual(validateDataset([{ ...base, coverage: 'core' } as any]).filter((i) => i.level === 'error'), []);
  assert.ok(
    validateDataset([{ ...base, coverage: 'full' } as any]).some(
      (i) => i.level === 'error' && i.message.includes('缺少必填字段')
    )
  );
  assert.ok(
    validateDataset([{ ...base } as any]).some((i) => i.level === 'error' && i.message.includes('coverage'))
  );
});

test('分层校验：core 缺核心字段 heatPump 报错', () => {
  const specs = coreSpecs();
  delete specs.heatPump;
  const base = {
    brand: '测试',
    series: '测试车',
    slug: 'test-car',
    coverage: 'core',
    sources: [
      { id: 's1', type: 'official', title: '官网', url: 'https://example.com', retrievedAt: '2026-12-01' },
    ],
    trims: [{ id: 'test-car-pro', name: 'Pro', sourceIds: ['s1'], specs }],
  };
  const errors = validateDataset([base as any]).filter((i) => i.level === 'error');
  assert.ok(errors.some((i) => i.message.includes('缺少必填字段') && i.message.includes('heatPump')));
});

test('loader 将车系 coverage 透传到每个 LoadedTrim', () => {
  for (const s of dataset.series) {
    for (const t of s.trims) {
      const loaded = getTrim(dataset, t.id)!;
      assert.equal(loaded.coverage, s.coverage, `${t.id} 的 coverage 应与车系 ${s.slug} 一致`);
    }
  }
});

test('核心字段清单固定为 17 个，requiredFields 按档位返回', () => {
  assert.equal(CORE_FIELD_KEYS.length, 17);
  for (const key of CORE_FIELD_KEYS) {
    assert.ok(FIELD_MAP.has(key), `核心字段 ${key} 应为已定义字段`);
    assert.equal(FIELD_MAP.get(key)!.core, true, `核心字段 ${key} 应标记 core`);
  }
  assert.equal(requiredFields('core').length, 17);
  assert.equal(requiredFields('full').length, FIELDS.length);
  assert.equal(requiredFields().length, FIELDS.length);
});

test('数据集加载：至少包含现有 5 个车系 13 个配置', () => {
  assert.ok(dataset.series.length >= 5);
  assert.ok(dataset.trims.length >= 13);
});

test('校验通过且无错误无警告', () => {
  const issues = validateDataset(dataset.series);
  assert.deepEqual(issues.filter((i) => i.level === 'error'), []);
  assert.deepEqual(issues.filter((i) => i.level === 'warning'), []);
});

test('来源仅限品牌官网与工信部公告', () => {
  for (const s of dataset.series) {
    for (const src of s.sources) {
      assert.ok(['official', 'miit'].includes(src.type), `${s.slug} 来源 ${src.id} 类型不合法`);
      assert.ok(
        !/autohome|dongchedi|zol\.com\.cn|pcauto|yiche/i.test(src.url),
        `${s.slug} 来源 ${src.id} 使用了第三方汽车媒体`
      );
      assert.match(src.url, /^https?:\/\//);
      assert.match(src.retrievedAt, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});

test('必填字段全部存在且类型正确', () => {
  for (const t of dataset.trims) {
    for (const f of requiredFields(t.coverage)) {
      assert.notEqual(t.specs[f.key], undefined, `${t.id} 缺少 ${f.key}`);
    }
  }
});

test('formatValue 输出单位与中文枚举', () => {
  assert.equal(formatValue(FIELD_MAP.get('price')!, 25.35), '25.35 万元');
  assert.equal(formatValue(FIELD_MAP.get('driveType')!, 'rwd'), '后置后驱');
  assert.equal(formatValue(FIELD_MAP.get('heatPump')!, true), '有');
  assert.equal(formatValue(FIELD_MAP.get('heatPump')!, false), '无');
  assert.equal(formatValue(FIELD_MAP.get('fuel') ?? FIELD_MAP.get('price')!, null), '—');
  assert.equal(formatValue(FIELD_MAP.get('price')!, 25), '25 万元');
});

test('双车对比：差异识别与最优项', () => {
  const a = getTrim(dataset, 'xiaomi-yu7-2025-rwd')!;
  const b = getTrim(dataset, 'tesla-model-y-2025-rwd')!;
  const res = compareTrims([a, b]);
  assert.equal(res.trims.length, 2);
  assert.ok(res.sections.length >= 5);

  const basic = res.sections.find((s) => s.group === 'basic')!;
  const priceRow = basic.rows.find((r) => r.key === 'price')!;
  assert.equal(priceRow.differs, true);
  assert.equal(priceRow.cells[0].best, false, '已去掉方向，不应标更优');
  assert.equal(priceRow.cells[1].best, false);

  const energy = res.sections.find((s) => s.group === 'powertrain')!;
  const rangeRow = energy.rows.find((r) => r.key === 'cltcRange')!;
  assert.equal(rangeRow.cells[0].best, false);

  assert.ok(res.facts.some((f) => f.includes('指导价')), '应生成价格结论');
  assert.ok(res.facts.some((f) => f.includes('续航')), '应生成续航结论');
});

test('对比引擎：至少两个配置', () => {
  const a = getTrim(dataset, 'xiaomi-yu7-2025-rwd')!;
  assert.throws(() => compareTrims([a]));
});

test('对比引擎：全同项不标最优，缺值不参与最优', () => {
  const a = getTrim(dataset, 'xiaomi-yu7-2025-rwd')!;
  const b = getTrim(dataset, 'xiaomi-yu7-2025-pro-awd')!;
  const res = compareTrims([a, b]);
  for (const s of res.sections) {
    for (const r of s.rows) {
      if (!r.differs) {
        assert.ok(r.cells.every((c) => !c.best), `${r.key} 相同项不应标最优`);
      }
    }
  }
});

test('查询：价格与能源类型筛选', () => {
  const index = buildIndex(dataset);
  assert.ok(index.length >= 13);
  const under20 = filterCars(index, { maxPrice: 20 });
  assert.ok(under20.length >= 1);
  assert.ok(under20.every((it) => it.price !== null && it.price <= 20));
  const erev = filterCars(index, { energyType: 'erev' });
  assert.ok(erev.length >= 1);
  assert.ok(erev.every((it) => it.energyType === 'erev'));
  const q = filterCars(index, { query: '小米' });
  assert.ok(q.length >= 1);
  assert.ok(q.every((it) => `${it.brand}${it.series}${it.name}`.includes('小米')));
  const sorted = filterCars(index, { sort: 'price_asc' });
  assert.ok(sorted[0].price! <= sorted[sorted.length - 1].price!);
});
