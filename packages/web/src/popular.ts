import { readFileSync } from 'node:fs';

/**
 * 校验精选静态对比对：每对必须是两个不同且存在的配置 id，且不允许重复
 * （含反向重复，a vs b 与 b vs a 视为同一对）。任何非法输入抛出错误。
 */
export function selectPopularPairs(
  existingIds: Set<string>,
  pairs: Array<[string, string]>
): Array<[string, string]> {
  if (!Array.isArray(pairs)) throw new Error('精选对比配置应为数组');
  const seen = new Set<string>();
  const out: Array<[string, string]> = [];
  pairs.forEach((pair, index) => {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new Error(`精选对比第 ${index + 1} 项应为包含两个配置 id 的二元组`);
    }
    const [a, b] = pair;
    if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
      throw new Error(`精选对比第 ${index + 1} 项的两个 id 应为非空字符串`);
    }
    if (a === b) {
      throw new Error(`精选对比第 ${index + 1} 项的两个 id 相同：${a}`);
    }
    if (!existingIds.has(a)) {
      throw new Error(`精选对比第 ${index + 1} 项引用了不存在的配置：${a}`);
    }
    if (!existingIds.has(b)) {
      throw new Error(`精选对比第 ${index + 1} 项引用了不存在的配置：${b}`);
    }
    const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(key)) {
      throw new Error(`精选对比存在重复的组合：${a} vs ${b}`);
    }
    seen.add(key);
    out.push([a, b]);
  });
  return out;
}

/** 读取 data/popular-compares.json 并校验其中的 pairs */
export function loadPopularPairs(filePath: string, existingIds: Set<string>): Array<[string, string]> {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as { pairs?: unknown };
  if (!raw || !Array.isArray(raw.pairs)) {
    throw new Error(`${filePath} 缺少 pairs 数组`);
  }
  return selectPopularPairs(existingIds, raw.pairs as Array<[string, string]>);
}
