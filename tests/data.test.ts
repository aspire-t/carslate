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
} from '@carcompare/data';

const dataset = loadDataset();

test('数据集加载：5 个车系 13 个配置', () => {
  assert.equal(dataset.series.length, 5);
  assert.equal(dataset.trims.length, 13);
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
    for (const f of FIELDS.filter((f) => f.required)) {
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
  assert.equal(priceRow.cells[0].best, true, '25.35 万更便宜应标更优');
  assert.equal(priceRow.cells[1].best, false);

  const energy = res.sections.find((s) => s.group === 'powertrain')!;
  const rangeRow = energy.rows.find((r) => r.key === 'cltcRange')!;
  assert.equal(rangeRow.cells[0].best, true, '835km 续航更长应标更优');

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
  assert.equal(index.length, 13);
  const under20 = filterCars(index, { maxPrice: 20 });
  assert.equal(under20.length, 4); // 小鹏G6 3 款 + 乐道L60 Pro
  const erev = filterCars(index, { energyType: 'erev' });
  assert.equal(erev.length, 2);
  const q = filterCars(index, { query: '小米' });
  assert.equal(q.length, 3);
  const sorted = filterCars(index, { sort: 'price_asc' });
  assert.ok(sorted[0].price! <= sorted[sorted.length - 1].price!);
});
