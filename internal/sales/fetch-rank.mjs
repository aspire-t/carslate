#!/usr/bin/env node
/**
 * 内部销量原始数据抓取脚本（可重跑，不随站点构建执行）。
 *
 * 从懂车帝公开销量排行接口抓取 2026-01..2026-11 每月新能源车销量：
 * new_energy_type=1..4（纯电/插混/增程等）逐类型分页抓取，按 series_id 合并，
 * 同一车系在多个能源类型出现时保留单月销量（count）最高的一条，并记录来源 energyType。
 * 结果写入同目录 sales-raw-2026.json，再由 `npm run sales:analyze` 生成选品清单。
 *
 * 失败保护：HTTP 200 但返回错误码、缺少 data.list / data.paging、某月某能源类型 0 条记录
 * 或达到分页上限时一律抛错；全部月份成功后才用临时文件 rename 覆盖旧文件，保留原文件不变。
 *
 * 仅用于内部选品；抓取结果与销量数字不得进入 data/ 或公开站点产物。
 */
import { renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW_PATH = join(HERE, 'sales-raw-2026.json');

const API_BASE =
  'https://www.dongchedi.com/motor/pc/car/rank_data?aid=1839&app_name=auto_web_pc' +
  '&city_name=%E5%8C%97%E4%BA%AC&rank_data_type=11&brand_id=&manufacturer=' +
  '&series_type=&nation=0&outter_city_name=&car_ids=&struct_id=';
const MONTHS = Array.from({ length: 11 }, (_, index) => `2026${String(index + 1).padStart(2, '0')}`);
const NEW_ENERGY_TYPES = [1, 2, 3, 4];
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_ATTEMPTS = 6;
const SUCCESS_CODES = new Set([0, 200, '0', '200', 'ok', 'success']);
const API_CODE_KEYS = ['code', 'errcode', 'error_code', 'err_no', 'status', 'status_code'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 校验排行接口响应：拒绝 API 错误码与缺少 data.list / data.paging 的错误载荷，
 * 返回已校验的 data 对象。
 */
export function assertRankPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('接口响应不是 JSON 对象');
  }
  for (const key of API_CODE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    const value = payload[key];
    if (value === undefined || value === null) continue;
    const normalized = typeof value === 'string' ? value.toLowerCase() : value;
    if (!SUCCESS_CODES.has(normalized)) {
      const detail = payload.message ?? payload.msg ?? payload.err_msg ?? '';
      throw new Error(
        `接口返回错误码 ${key}=${String(value)}${detail ? `（${String(detail)}）` : ''}`
      );
    }
  }
  const data = payload.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.list)) {
    throw new Error('接口响应缺少 data.list 数组');
  }
  if (!data.paging || typeof data.paging !== 'object' || Array.isArray(data.paging)) {
    throw new Error('接口响应缺少 data.paging 对象');
  }
  return data;
}

async function requestRank(
  url,
  { fetchImpl = globalThis.fetch, attempts = MAX_ATTEMPTS, sleepFn = sleep } = {}
) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch 实现不可用');
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://www.dongchedi.com/sales',
        },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      return assertRankPayload(payload);
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) break;
      await sleepFn(800 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function fetchMonth(
  month,
  {
    fetchImpl = globalThis.fetch,
    attempts = MAX_ATTEMPTS,
    sleepFn = sleep,
    maxPages = MAX_PAGES,
  } = {}
) {
  const bySeries = new Map();
  for (const energyType of NEW_ENERGY_TYPES) {
    let page = 0;
    let hasMore = true;
    let typeRecords = 0;
    while (hasMore) {
      if (page >= maxPages) {
        throw new Error(
          `${month} new_energy_type=${energyType} 达到分页上限 ${maxPages} 页，拒绝写入不完整数据`
        );
      }
      const offset = page * PAGE_SIZE;
      const url = `${API_BASE}&month=${month}&count=${PAGE_SIZE}&offset=${offset}&new_energy_type=${energyType}`;
      const data = await requestRank(url, { fetchImpl, attempts, sleepFn });
      const list = data.list;
      typeRecords += list.length;
      for (const record of list) {
        const previous = bySeries.get(record.series_id);
        if (!previous || record.count > previous.count) {
          bySeries.set(record.series_id, { ...record, energyType });
        }
      }
      page += 1;
      hasMore = Boolean(data.paging.has_more);
      if (list.length === 0 && hasMore) {
        throw new Error(`${month} new_energy_type=${energyType} 响应 has_more=true 但列表为空`);
      }
    }
    if (typeRecords === 0) {
      throw new Error(
        `${month} new_energy_type=${energyType} 返回 0 条记录，拒绝写入不完整数据`
      );
    }
  }
  const records = [...bySeries.values()];
  if (records.length === 0) {
    throw new Error(`${month} 未获得任何车系记录，拒绝写入不完整数据`);
  }
  return records;
}

function writeRawAtomic(rawPath, content) {
  const tempPath = `${rawPath}.${process.pid}.tmp`;
  try {
    writeFileSync(tempPath, content);
    renameSync(tempPath, rawPath);
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // 临时文件可能尚未创建或已被 rename，忽略清理失败。
    }
    throw error;
  }
}

export async function run({
  fetchImpl = globalThis.fetch,
  rawPath = RAW_PATH,
  log = console.log,
  months = MONTHS,
  attempts = MAX_ATTEMPTS,
  sleepFn = sleep,
  maxPages = MAX_PAGES,
} = {}) {
  const output = {};
  for (const month of months) {
    const records = await fetchMonth(month, { fetchImpl, attempts, sleepFn, maxPages });
    output[month] = records;
    log(`${month}: ${records.length} 车系`);
  }
  writeRawAtomic(rawPath, `${JSON.stringify(output, null, 1)}\n`);
  log(`已写入 ${rawPath}`);
  return output;
}

async function main() {
  await run();
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error('抓取失败:', error);
    process.exitCode = 1;
  });
}
