import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterGuideTrims,
  parseGuideParams,
  prioritizedGroups,
  toGuideParams,
  type CarIndexItem,
  type FieldGroup,
  type FocusArea,
  type GuideFilters,
} from '@carcompare/data';

function item(id: string, over: Partial<CarIndexItem> = {}): CarIndexItem {
  return {
    id,
    name: `配置 ${id}`,
    brand: '测试品牌',
    series: '测试车系',
    seriesSlug: `test-${id}`,
    coverage: 'core',
    price: 20,
    energyType: 'bev',
    level: 'midsize',
    bodyType: 'suv',
    seats: 5,
    cltcRange: 500,
    zeroTo100: 7,
    driveType: 'rwd',
    ...over,
  };
}

const ids = (items: CarIndexItem[]): string[] => items.map((i) => i.id);

test('引导筛选：预算区间边界 15-20 / 20-25 / 25-30', () => {
  const items = [
    item('p14.99', { price: 14.99 }),
    item('p15', { price: 15 }),
    item('p19.99', { price: 19.99 }),
    item('p20', { price: 20 }),
    item('p24.99', { price: 24.99 }),
    item('p25', { price: 25 }),
    item('p30', { price: 30 }),
    item('p30.01', { price: 30.01 }),
    item('pnull', { price: null }),
  ];

  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20' })), ['p15', 'p19.99']);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '20-25' })), ['p20', 'p24.99']);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '25-30' })), ['p25', 'p30']);
});

test('引导筛选：body/energy/seats 精确匹配，缺失字段不匹配非空条件', () => {
  const items = [
    item('suv-bev-5', { bodyType: 'suv', energyType: 'bev', seats: 5, price: 18 }),
    item('sedan-bev-5', { bodyType: 'sedan', energyType: 'bev', seats: 5, price: 18 }),
    item('suv-phev-5', { bodyType: 'suv', energyType: 'phev', seats: 5, price: 18 }),
    item('suv-bev-6', { bodyType: 'suv', energyType: 'bev', seats: 6, price: 18 }),
    item('suv-erev-7', { bodyType: 'suv', energyType: 'erev', seats: 7, price: 18 }),
    item('missing', { bodyType: null, energyType: null, seats: null, price: 18 }),
  ];

  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', bodyType: 'suv' })), [
    'suv-bev-5',
    'suv-phev-5',
    'suv-bev-6',
    'suv-erev-7',
  ]);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', bodyType: 'sedan' })), [
    'sedan-bev-5',
  ]);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', energyType: 'phev' })), [
    'suv-phev-5',
  ]);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', energyType: 'erev' })), [
    'suv-erev-7',
  ]);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', seats: 5 })), [
    'suv-bev-5',
    'sedan-bev-5',
    'suv-phev-5',
  ]);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', seats: 6 })), ['suv-bev-6']);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20' })), [
    'suv-bev-5',
    'sedan-bev-5',
    'suv-phev-5',
    'suv-bev-6',
    'suv-erev-7',
    'missing',
  ]);
  // 缺失字段不匹配任何非空筛选条件
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', bodyType: 'mpv' })), []);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20', seats: 7, bodyType: 'sedan' })), []);
});

test('引导筛选：结果保持输入顺序，不排序', () => {
  const items = [
    item('mid', { price: 22 }),
    item('low', { price: 16 }),
    item('high', { price: 29 }),
  ];
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '15-20' })), ['low']);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '20-25' })), ['mid']);
  assert.deepEqual(ids(filterGuideTrims(items, { budget: '25-30' })), ['high']);

  const sameRange = [item('c', { price: 27 }), item('a', { price: 25 }), item('b', { price: 30 })];
  assert.deepEqual(ids(filterGuideTrims(sameRange, { budget: '25-30' })), ['c', 'a', 'b']);
});

test('引导筛选：focus 不影响入选结果', () => {
  const items = [
    item('a', { price: 18, bodyType: 'suv', energyType: 'bev', seats: 5 }),
    item('b', { price: 19, bodyType: 'sedan', energyType: 'phev', seats: 5 }),
    item('c', { price: 17, bodyType: 'suv', energyType: 'erev', seats: 6 }),
    item('d', { price: 18, bodyType: 'mpv', energyType: 'bev', seats: 7 }),
  ];
  const base: GuideFilters = { budget: '15-20', bodyType: 'suv' };
  const expected = ids(filterGuideTrims(items, base));
  assert.deepEqual(expected, ['a', 'c']);

  const focuses: FocusArea[] = ['space', 'range', 'smart', 'comfort', 'power'];
  for (const focus of focuses) {
    const result = filterGuideTrims(items, { ...base, focus });
    assert.deepEqual(ids(result), expected, `focus=${focus} 不应改变入选结果`);
  }
});

test('分组排序：无 focus 用基础顺序，focus 只提前对应分组并保持其余相对顺序', () => {
  const base: FieldGroup[] = ['basic', 'body', 'powertrain', 'charging', 'chassis', 'adas', 'cabin'];
  assert.deepEqual(prioritizedGroups(), base);
  assert.deepEqual(prioritizedGroups(undefined), base);

  const cases: Array<[FocusArea, FieldGroup[]]> = [
    ['space', ['body', 'basic', 'powertrain', 'charging', 'chassis', 'adas', 'cabin']],
    ['range', ['charging', 'powertrain', 'basic', 'body', 'chassis', 'adas', 'cabin']],
    ['smart', ['adas', 'basic', 'body', 'powertrain', 'charging', 'chassis', 'cabin']],
    ['comfort', ['cabin', 'basic', 'body', 'powertrain', 'charging', 'chassis', 'adas']],
    ['power', ['powertrain', 'basic', 'body', 'charging', 'chassis', 'adas', 'cabin']],
  ];

  for (const [focus, expected] of cases) {
    const actual = prioritizedGroups(focus);
    assert.deepEqual(actual, expected, `focus=${focus} 的分组顺序`);
    assert.equal(actual.length, base.length);
    assert.deepEqual([...actual].sort(), [...base].sort(), `focus=${focus} 不应增删分组`);
  }

  // 连续调用不共享/污染返回数组
  const first = prioritizedGroups('space');
  first.push('basic');
  assert.deepEqual(prioritizedGroups('space'), cases[0][1]);
  assert.deepEqual(prioritizedGroups(), base);
});

test('引导参数解析：合法参数', () => {
  assert.deepEqual(parseGuideParams(new URLSearchParams('budget=15-20')), { budget: '15-20' });
  assert.deepEqual(parseGuideParams(new URLSearchParams('budget=20-25&body=suv')), {
    budget: '20-25',
    bodyType: 'suv',
  });
  assert.deepEqual(
    parseGuideParams(new URLSearchParams('budget=25-30&body=mpv&energy=erev&seats=7&focus=comfort')),
    { budget: '25-30', bodyType: 'mpv', energyType: 'erev', seats: 7, focus: 'comfort' }
  );
  assert.deepEqual(parseGuideParams(new URLSearchParams('budget=15-20&body=sedan')), {
    budget: '15-20',
    bodyType: 'sedan',
  });
});

test('引导参数解析：缺 budget 或任一参数非法返回 null', () => {
  const invalid = [
    '',
    'body=suv',
    'budget=',
    'budget=10-15',
    'budget=15-30',
    'budget=15-20&body=truck',
    'budget=15-20&body=',
    'budget=15-20&energy=hev',
    'budget=15-20&energy=',
    'budget=15-20&seats=4',
    'budget=15-20&seats=8',
    'budget=15-20&seats=abc',
    'budget=15-20&seats=',
    'budget=15-20&focus=price',
    'budget=15-20&focus=',
  ];
  for (const qs of invalid) {
    assert.equal(parseGuideParams(new URLSearchParams(qs)), null, `应返回 null：${qs}`);
  }
});

test('引导参数 URL 往返一致', () => {
  const cases: GuideFilters[] = [
    { budget: '15-20' },
    { budget: '20-25', bodyType: 'sedan' },
    { budget: '25-30', energyType: 'erev', seats: 6 },
    { budget: '15-20', bodyType: 'suv', energyType: 'bev', seats: 5, focus: 'range' },
    { budget: '25-30', focus: 'power' },
  ];
  for (const filters of cases) {
    const params = toGuideParams(filters);
    const parsed = parseGuideParams(new URLSearchParams(params.toString()));
    assert.deepEqual(parsed, filters, `往返不一致：${params.toString()}`);
    const viaUrl = new URL(`https://example.test/guide.html?${params.toString()}`);
    assert.deepEqual(parseGuideParams(viaUrl.searchParams), filters);
  }

  assert.equal(toGuideParams({ budget: '15-20' }).toString(), 'budget=15-20');
  assert.equal(
    toGuideParams({ budget: '20-25', bodyType: 'suv', seats: 5 }).toString(),
    'budget=20-25&body=suv&seats=5'
  );
});
