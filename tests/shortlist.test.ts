import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHORTLIST_KEY,
  SHORTLIST_MAX,
  addToShortlist,
  buildChecklist,
  clearShortlist,
  readShortlist,
  removeFromShortlist,
  type ChecklistSection,
  type ShortlistStorage,
} from '@carcompare/data';

class MemoryStorage implements ShortlistStorage {
  map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

test('候选清单：常量', () => {
  assert.equal(SHORTLIST_KEY, 'carcompare.candidates.v1');
  assert.equal(SHORTLIST_MAX, 4);
});

test('候选清单：添加、去重、第 5 个返回 full', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(readShortlist(storage), []);

  assert.deepEqual(addToShortlist(storage, 'a'), { ids: ['a'], result: 'added' });
  assert.deepEqual(readShortlist(storage), ['a']);

  assert.deepEqual(addToShortlist(storage, 'a'), { ids: ['a'], result: 'duplicate' });
  assert.deepEqual(readShortlist(storage), ['a']);

  assert.equal(addToShortlist(storage, 'b').result, 'added');
  assert.equal(addToShortlist(storage, 'c').result, 'added');
  assert.deepEqual(addToShortlist(storage, 'd'), { ids: ['a', 'b', 'c', 'd'], result: 'added' });

  assert.deepEqual(addToShortlist(storage, 'e'), { ids: ['a', 'b', 'c', 'd'], result: 'full' });
  assert.deepEqual(readShortlist(storage), ['a', 'b', 'c', 'd']);
  // 已满时重复添加已存在 id 仍报 duplicate
  assert.equal(addToShortlist(storage, 'c').result, 'duplicate');
});

test('候选清单：移除与清空', () => {
  const storage = new MemoryStorage();
  for (const id of ['a', 'b', 'c']) addToShortlist(storage, id);

  assert.deepEqual(removeFromShortlist(storage, 'b'), ['a', 'c']);
  assert.deepEqual(readShortlist(storage), ['a', 'c']);
  assert.deepEqual(removeFromShortlist(storage, 'missing'), ['a', 'c']);

  clearShortlist(storage);
  assert.deepEqual(readShortlist(storage), []);
  assert.equal(addToShortlist(storage, 'a').result, 'added');
});

test('候选清单：损坏 JSON、非数组、非字符串、重复与超长输入', () => {
  const corrupt = new MemoryStorage();
  corrupt.setItem(SHORTLIST_KEY, '{not json');
  assert.deepEqual(readShortlist(corrupt), []);

  const object = new MemoryStorage();
  object.setItem(SHORTLIST_KEY, '{"a":1}');
  assert.deepEqual(readShortlist(object), []);

  const mixed = new MemoryStorage();
  mixed.setItem(SHORTLIST_KEY, JSON.stringify(['a', 1, null, 'a', '', 'b']));
  assert.deepEqual(readShortlist(mixed), ['a', 'b']);

  const tooMany = new MemoryStorage();
  tooMany.setItem(SHORTLIST_KEY, JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f']));
  assert.deepEqual(readShortlist(tooMany), ['a', 'b', 'c', 'd']);

  const nullValue = new MemoryStorage();
  nullValue.setItem(SHORTLIST_KEY, 'null');
  assert.deepEqual(readShortlist(nullValue), []);
});

test('候选清单：storage 读写抛错不抛出', () => {
  const throwingGet: ShortlistStorage = {
    getItem() {
      throw new Error('storage disabled');
    },
    setItem() {
      throw new Error('storage disabled');
    },
  };
  assert.deepEqual(readShortlist(throwingGet), []);
  const outcome = addToShortlist(throwingGet, 'a');
  assert.equal(outcome.result, 'added');
  assert.deepEqual(outcome.ids, ['a']);

  const throwingSet: ShortlistStorage = {
    getItem: () => null,
    setItem() {
      throw new Error('quota exceeded');
    },
  };
  assert.doesNotThrow(() => addToShortlist(throwingSet, 'a'));
  assert.doesNotThrow(() => removeFromShortlist(throwingSet, 'a'));
  assert.doesNotThrow(() => clearShortlist(throwingSet));
});

const FORBIDDEN = /推荐|最|更优|值得/;

const fullSpecs: Record<string, number | string | boolean> = {
  price: 24.99,
  level: 'midsize',
  bodyType: 'suv',
  energyType: 'bev',
  seats: 5,
  year: 2026,
  length: 4820,
  width: 1920,
  height: 1660,
  wheelbase: 2950,
  curbWeight: 2050,
  trunkVolume: 500,
  dragCoefficient: 0.25,
  batteryCapacity: 82,
  batteryType: 'nmc',
  cltcRange: 620,
  motorPower: 220,
  zeroTo100: 5.9,
  driveType: 'awd',
  minTurningRadius: 5.6,
  fastChargePower: 180,
  fastChargeTime30to80: 30,
  slowChargePower: 7,
  v2lPower: 3.3,
  heatPump: true,
  frontSuspension: 'double_wishbone',
  rearSuspension: 'multilink',
  airSuspension: false,
  cdcDamping: true,
  adasLevel: 'L2plus',
  lidarCount: 1,
  cameraCount: 11,
  radarCount: 5,
  highwayNoa: true,
  cityNoa: false,
  screenSize: 15.6,
  hud: true,
  frontSeatHeat: true,
  frontSeatVent: true,
  frontSeatMassage: false,
  rearSeatHeat: true,
  fridge: true,
  sunroof: 'panoramic',
  audioBrand: '测试音响',
  speakerCount: 21,
  wirelessCharging: true,
  powerTailgate: true,
  rearScreen: true,
};

function textOf(sections: ChecklistSection[]): string {
  return sections.map((s) => `${s.title} ${s.items.join(' ')}`).join('\n');
}

test('到店清单：固定 6 组、含车型名、各项非空', () => {
  const sections = buildChecklist({
    id: 'trim-1',
    brand: '测试品牌',
    series: '测试车系',
    name: '长续航四驱版',
    specs: fullSpecs,
  });

  assert.deepEqual(
    sections.map((s) => s.key),
    ['space', 'infotainment', 'charging', 'testdrive', 'configs', 'price']
  );
  assert.deepEqual(
    sections.map((s) => s.title),
    ['空间', '车机与屏幕', '真实补能', '试驾质感', '配置实车有无', '价格与权益']
  );
  for (const section of sections) {
    assert.ok(section.items.length > 0, `${section.key} 应至少有一项`);
    for (const line of section.items) {
      assert.ok(line.trim().length > 0, `${section.key} 存在空条目`);
    }
  }

  const text = textOf(sections);
  assert.ok(text.includes('测试品牌'), '应含品牌名');
  assert.ok(text.includes('测试车系'), '应含车系名');
  assert.ok(text.includes('长续航四驱版'), '应含配置名');
});

test('到店清单：用已填数值生成可核对句子，不把缺失当成“无”', () => {
  const withSpecs = buildChecklist({
    id: 'trim-1',
    brand: '测试品牌',
    series: '测试车系',
    name: '长续航四驱版',
    specs: fullSpecs,
  });
  const text = textOf(withSpecs);
  assert.ok(text.includes('后备厢容积 500 L'));
  assert.ok(text.includes('轴距 2950 mm'));
  assert.ok(text.includes('24.99 万元'));
  assert.ok(text.includes('CLTC 纯电续航 620 km'));
  assert.ok(text.includes('热泵空调：有'));
  assert.ok(!text.includes('参数表未收录相关参数'), '全量参数不应出现未收录提示');

  const empty = buildChecklist({
    id: 'trim-2',
    brand: '测试品牌',
    series: '测试车系',
    name: '入门版',
    specs: {},
  });
  assert.equal(empty.length, 6);
  const emptyText = textOf(empty);
  assert.ok(emptyText.includes('参数表未收录相关参数'));
  assert.ok(!emptyText.includes('：无'), '缺失字段不应显示为“无”');
  assert.ok(!emptyText.includes('：有'), '缺失字段不应显示为“有”');

  const partial = buildChecklist({
    id: 'trim-3',
    brand: '测试品牌',
    series: '测试车系',
    name: '中配版',
    specs: { price: 19.99, seats: 6, trunkVolume: 320, heatPump: false },
  });
  const partialText = textOf(partial);
  assert.ok(partialText.includes('后备厢容积 320 L'));
  assert.ok(partialText.includes('座位数 6 座'));
  assert.ok(partialText.includes('热泵空调：无'), '已明确填写的布尔值应按实显示');
  assert.ok(partialText.includes('厂商指导价 19.99 万元'));
});

test('到店清单：文案不含倾向性用语', () => {
  const specSets: Array<Record<string, number | string | boolean>> = [
    {},
    fullSpecs,
    { price: 15, seats: 5, heatPump: true, driveType: 'fwd', batteryType: 'lfp', sunroof: 'none' },
  ];
  for (const specs of specSets) {
    const sections = buildChecklist({
      id: 'trim-x',
      brand: '测试品牌',
      series: '测试车系',
      name: '配置',
      specs,
    });
    for (const section of sections) {
      assert.ok(!FORBIDDEN.test(section.title), `标题含倾向性用语：${section.title}`);
      for (const line of section.items) {
        assert.ok(!FORBIDDEN.test(line), `条目含倾向性用语：${line}`);
      }
    }
  }
});
