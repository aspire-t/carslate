import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createCarCompareServer } from '../packages/mcp/src/server';
import { loadDataset, loadReviewDataset } from '@carcompare/data';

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

test('MCP：注册五个工具', async () => {
  const { client, server } = await connect();
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    'compare_trims',
    'filter_cars',
    'get_reviewer_views',
    'get_trim',
    'search_cars',
  ]);
  await client.close();
  await server.close();
});

test('MCP：get_reviewer_views 返回带出处的观点与使用约束', async () => {
  const reviewData = loadReviewDataset();
  const target = reviewData.seriesReviews.find((sr) => sr.reviews.some((r) => r.points.length > 0));
  assert.ok(target, '真实数据中应至少有一个车系的车评人观点');
  const { client, server } = await connect();
  const res = parseResult(await client.callTool({ name: 'get_reviewer_views', arguments: { series: target.seriesSlug } }));
  assert.equal(res.status, 'ok');
  assert.equal(res.dimensions.length, 6);
  const points = res.dimensions.flatMap((d: any) => d.points);
  assert.ok(points.length >= 1);
  for (const p of points) {
    assert.ok(p.reviewer?.name && p.platformLabel && p.publishedAt && p.url.startsWith('http') && p.summary);
  }
  assert.ok(res.usage.includes('原文链接') && res.usage.includes('不得'));
  assert.equal(JSON.stringify(res).includes('"rating"'), false);
  await client.close();
  await server.close();
});

test('MCP：get_reviewer_views 不存在的车系返回 no_match', async () => {
  const { client, server } = await connect();
  const res = parseResult(await client.callTool({ name: 'get_reviewer_views', arguments: { series: '不存在的车系' } }));
  assert.equal(res.status, 'no_match');
  await client.close();
  await server.close();
});

test('MCP：get_reviewer_views 指定维度只返回该维度', async () => {
  const reviewData = loadReviewDataset();
  const target = reviewData.seriesReviews.find((sr) => sr.reviews.some((r) => r.points.length > 0));
  assert.ok(target);
  const dimension = target.reviews.flatMap((r) => r.points)[0].dimension;
  const { client, server } = await connect();
  const res = parseResult(
    await client.callTool({ name: 'get_reviewer_views', arguments: { series: target.seriesSlug, dimension } })
  );
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.dimensions.map((d: any) => d.key), [dimension]);
  assert.ok(res.dimensions[0].points.length >= 1);
  await client.close();
  await server.close();
});

test('MCP：search_cars 与 get_trim 返回来源、采集日期与 coverage', async () => {
  const { client, server } = await connect();
  const search = parseResult(await client.callTool({ name: 'search_cars', arguments: { query: '小米' } }));
  assert.ok(search.total >= 1);
  assert.ok(search.cars.length >= 1);
  for (const c of search.cars) {
    assert.ok(c.id, '每条结果都应有 id');
    assert.equal(typeof c.priceWan, 'number', '每条结果都应有指导价');
    assert.ok(c.page.includes(c.id), '每条结果都应有详情页链接');
    assert.ok(['core', 'full'].includes(c.coverage), 'search_cars 应返回合法 coverage');
  }
  const id = search.cars[0].id;

  const trim = parseResult(await client.callTool({ name: 'get_trim', arguments: { id } }));
  assert.equal(trim.id, id);
  assert.ok(trim.specs.price);
  assert.ok(['core', 'full'].includes(trim.coverage), 'get_trim 应返回合法 coverage');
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

test('MCP：compare_trims 只输出差异项，不含 best/facts 倾向字段', async () => {
  const { client, server } = await connect();
  const res = parseResult(
    await client.callTool({
      name: 'compare_trims',
      arguments: { ids: ['xiaomi-yu7-2025-rwd', 'tesla-model-y-2025-rwd'] },
    })
  );
  assert.equal(res.trims.length, 2);
  assert.equal('facts' in res, false, 'compare_trims 不应输出 facts');
  assert.equal('best' in res, false, 'compare_trims 不应输出 best');
  assert.ok(res.sections.length >= 1);
  assert.ok(res.sections.every((s: any) => s.rows.every((r: any) => r.differs)));
  for (const s of res.sections) {
    for (const r of s.rows) {
      for (const v of r.values) {
        assert.deepEqual(Object.keys(v).sort(), ['display', 'raw'], `${r.key} 的 values 项只应有 display/raw`);
        assert.equal('best' in v, false, `${r.key} 不应标注 best`);
      }
    }
  }
  assert.equal(JSON.stringify(res).includes('"best"'), false);
  assert.equal(JSON.stringify(res).includes('"facts"'), false);
  assert.ok(res.sources['xiaomi-yu7-2025-rwd'].length >= 1);
  assert.ok(res.disclaimer.includes('来源'));
  await client.close();
  await server.close();
});

test('MCP：filter_cars 按价格与能源类型筛选并返回 coverage', async () => {
  const { client, server } = await connect();
  const res = parseResult(
    await client.callTool({
      name: 'filter_cars',
      arguments: { maxPrice: 20, energyType: 'bev', sort: 'price_asc' },
    })
  );
  assert.ok(res.total >= 1);
  assert.ok(res.cars.length >= 1);
  assert.ok(res.cars.every((c: any) => c.priceWan <= 20 && c.energyType === 'bev'));
  assert.ok(res.cars.every((c: any) => ['core', 'full'].includes(c.coverage)));
  await client.close();
  await server.close();
});
