#!/usr/bin/env node
/**
 * 内部销量原始数据抓取脚本（可重跑，不随站点构建执行）。
 *
 * 从懂车帝公开销量排行接口抓取 2026-01..2026-11 每月新能源车销量：
 * new_energy_type=1..4（纯电/插混/增程等）逐类型分页抓取，按 series_id 合并，
 * 同一车系在多个能源类型出现时保留单月销量（count）最高的一条，并记录来源 energyType。
 * 结果写入同目录 sales-raw-2026.json，再由 `npm run sales:analyze` 生成选品清单。
 *
 * 仅用于内部选品；抓取结果与销量数字不得进入 data/ 或公开站点产物。
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJSON(url, attempts = MAX_ATTEMPTS) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://www.dongchedi.com/sales',
        },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) break;
      await sleep(800 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function fetchMonth(month) {
  const bySeries = new Map();
  for (const energyType of NEW_ENERGY_TYPES) {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const offset = page * PAGE_SIZE;
      const url = `${API_BASE}&month=${month}&count=${PAGE_SIZE}&offset=${offset}&new_energy_type=${energyType}`;
      const payload = await getJSON(url);
      const list = payload.data?.list ?? [];
      for (const record of list) {
        const previous = bySeries.get(record.series_id);
        if (!previous || record.count > previous.count) {
          bySeries.set(record.series_id, { ...record, energyType });
        }
      }
      if (!payload.data?.paging?.has_more || list.length === 0) break;
      if (page === MAX_PAGES - 1) {
        console.warn(`警告: ${month} new_energy_type=${energyType} 达到分页上限 ${MAX_PAGES} 页`);
      }
    }
  }
  return [...bySeries.values()];
}

async function main() {
  const output = {};
  for (const month of MONTHS) {
    const records = await fetchMonth(month);
    output[month] = records;
    console.log(`${month}: ${records.length} 车系`);
  }
  writeFileSync(RAW_PATH, `${JSON.stringify(output, null, 1)}\n`);
  console.log(`已写入 ${RAW_PATH}`);
}

main().catch((error) => {
  console.error('抓取失败:', error);
  process.exitCode = 1;
});
