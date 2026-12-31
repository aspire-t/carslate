/**
 * 浏览器本地候选清单纯逻辑：只读写 localStorage 里的一串配置 id，
 * 最多保留 SHORTLIST_MAX 个；读写异常不抛出，避免阻断页面。
 */

export const SHORTLIST_KEY = 'carcompare.candidates.v1';
export const SHORTLIST_MAX = 4;

export interface ShortlistStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type AddShortlistResult = 'added' | 'duplicate' | 'full';

export interface AddShortlistOutcome {
  ids: string[];
  result: AddShortlistResult;
}

/** 读取候选清单：去重、截断到 4 个，损坏或异常返回 [] */
export function readShortlist(storage: ShortlistStorage): string[] {
  let raw: string | null;
  try {
    raw = storage.getItem(SHORTLIST_KEY);
  } catch {
    return [];
  }
  if (raw === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const ids: string[] = [];
  for (const value of parsed) {
    if (typeof value !== 'string' || value.length === 0) continue;
    if (ids.includes(value)) continue;
    ids.push(value);
    if (ids.length >= SHORTLIST_MAX) break;
  }
  return ids;
}

function writeShortlist(storage: ShortlistStorage, ids: string[]): void {
  try {
    storage.setItem(SHORTLIST_KEY, JSON.stringify(ids));
  } catch {
    // 存储不可用或被禁用时静默失败，不阻断页面
  }
}

export function addToShortlist(storage: ShortlistStorage, id: string): AddShortlistOutcome {
  const ids = readShortlist(storage);
  if (ids.includes(id)) return { ids, result: 'duplicate' };
  if (ids.length >= SHORTLIST_MAX) return { ids, result: 'full' };
  const next = [...ids, id];
  writeShortlist(storage, next);
  return { ids: next, result: 'added' };
}

export function removeFromShortlist(storage: ShortlistStorage, id: string): string[] {
  const ids = readShortlist(storage);
  const next = ids.filter((v) => v !== id);
  if (next.length !== ids.length) writeShortlist(storage, next);
  return next;
}

export function clearShortlist(storage: ShortlistStorage): void {
  writeShortlist(storage, []);
}
