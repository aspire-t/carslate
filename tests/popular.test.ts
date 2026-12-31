import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { selectPopularPairs } from '../packages/web/src/popular';

const ids = new Set(['a', 'b', 'c', 'd']);

test('精选对比：合法对按输入顺序原样返回', () => {
  const pairs: Array<[string, string]> = [
    ['a', 'b'],
    ['c', 'd'],
  ];
  assert.deepEqual(selectPopularPairs(ids, pairs), pairs);
});

test('精选对比：未知 id 抛错', () => {
  assert.throws(() => selectPopularPairs(ids, [['a', 'missing']]), /missing/);
  assert.throws(() => selectPopularPairs(ids, [['missing', 'a']]), /missing/);
});

test('精选对比：同一对中两个 id 相同抛错', () => {
  assert.throws(() => selectPopularPairs(ids, [['a', 'a']]), /相同/);
});

test('精选对比：重复对与反向重复对抛错', () => {
  assert.throws(
    () =>
      selectPopularPairs(ids, [
        ['a', 'b'],
        ['a', 'b'],
      ]),
    /重复/
  );
  assert.throws(
    () =>
      selectPopularPairs(ids, [
        ['a', 'b'],
        ['b', 'a'],
      ]),
    /重复/
  );
});

test('精选对比：非二元组抛错', () => {
  assert.throws(() => selectPopularPairs(ids, [['a'] as unknown as [string, string]]), /两个/);
  assert.throws(
    () => selectPopularPairs(ids, [['a', 'b', 'c'] as unknown as [string, string]]),
    /两个/
  );
  assert.throws(
    () => selectPopularPairs(ids, ['ab' as unknown as [string, string]]),
    /两个/
  );
  assert.throws(() => selectPopularPairs(ids, [[123, 'b'] as unknown as [string, string]]), /字符串/);
});

test('data/popular-compares.json 恰好配置 8 对精选对比且合法', () => {
  const file = fileURLToPath(new URL('../data/popular-compares.json', import.meta.url));
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { pairs?: unknown };
  assert.ok(Array.isArray(raw.pairs), 'pairs 应为数组');
  const pairs = raw.pairs as Array<[string, string]>;
  assert.equal(pairs.length, 8, '精选对比应为 8 对');
  const allIds = new Set(pairs.flat());
  // 校验每对合法以及无重复/反向重复（ids 取自配对自身）
  assert.deepEqual(selectPopularPairs(allIds, pairs), pairs);
});
