import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createCarCompareServer } from '../packages/mcp/src/server';
import { loadDataset } from '@carcompare/data';

async function connect() {
  const server = createCarCompareServer(loadDataset());
  const client = new Client({ name: 'test-client', version: '0.1.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server };
}

function parseResult(res: any): any {
  const text = res.content?.[0]?.text ?? '{}';
  return JSON.parse(text);
}

test('MCP：注册四个工具', async () => {
  const { client, server } = await connect();
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['compare_trims', 'filter_cars', 'get_trim', 'search_cars']);
  await client.close();
  await server.close();
});

test('MCP：search_cars 与 get_trim 返回来源和采集日期', async () => {
  const { client, server } = await connect();
  const search = parseResult(await client.callTool({ name: 'search_cars', arguments: { query: '小米' } }));
  assert.equal(search.total, 3);
  const id = search.cars[0].id;

  const trim = parseResult(await client.callTool({ name: 'get_trim', arguments: { id } }));
  assert.equal(trim.id, id);
  assert.ok(trim.specs.price);
  assert.ok(trim.sources.length >= 1);
  assert.ok(trim.sources[0].url.startsWith('http'));
  assert.match(trim.updatedAt, /^\d{4}-\d{2}-\d{2}$/);
  await client.close();
  await server.close();
});

test('MCP：get_trim 不存在的配置返回错误', async () => {
  const { client, server } = await connect();
  const res = await client.callTool({ name: 'get_trim', arguments: { id: 'not-exist' } });
  assert.equal(res.isError, true);
  await client.close();
  await server.close();
});

test('MCP：compare_trims 输出确定性结论与差异项', async () => {
  const { client, server } = await connect();
  const res = parseResult(
    await client.callTool({
      name: 'compare_trims',
      arguments: { ids: ['xiaomi-yu7-2025-rwd', 'tesla-model-y-2025-rwd'] },
    })
  );
  assert.equal(res.trims.length, 2);
  assert.ok(res.facts.length >= 2);
  assert.ok(res.sections.length >= 1);
  assert.ok(res.sections.every((s: any) => s.rows.every((r: any) => r.differs)));
  assert.ok(res.sources['xiaomi-yu7-2025-rwd'].length >= 1);
  assert.ok(res.disclaimer.includes('来源'));
  await client.close();
  await server.close();
});

test('MCP：filter_cars 按价格与能源类型筛选', async () => {
  const { client, server } = await connect();
  const res = parseResult(
    await client.callTool({
      name: 'filter_cars',
      arguments: { maxPrice: 20, energyType: 'bev', sort: 'price_asc' },
    })
  );
  assert.equal(res.total, 4);
  assert.ok(res.cars.every((c: any) => c.priceWan <= 20 && c.energyType === 'bev'));
  await client.close();
  await server.close();
});
