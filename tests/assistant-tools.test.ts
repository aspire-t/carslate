import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDataset, loadReviewDataset } from '@carcompare/data';
import { loadSettings } from '../packages/assistant/src/config';
import { executeTool, SYSTEM_PROMPT, TOOL_DEFINITIONS } from '../packages/assistant/src/tools';

test('SYSTEM_PROMPT 固定不表达倾向与引用规则', () => {
  assert.match(SYSTEM_PROMPT, /不评分/);
  assert.match(SYSTEM_PROMPT, /不推荐/);
  assert.match(SYSTEM_PROMPT, /原文链接/);
  assert.match(SYSTEM_PROMPT, /不编造/);
  assert.match(SYSTEM_PROMPT, /车评人/);
  assert.match(SYSTEM_PROMPT, /来源/);
  assert.match(SYSTEM_PROMPT, /采集日期/);
  assert.match(SYSTEM_PROMPT, /手机号/);
});

test('TOOL_DEFINITIONS 定义七个工具', () => {
  const names = TOOL_DEFINITIONS.map((d) => d.function.name).sort();
  assert.deepEqual(names, [
    'compare_trims',
    'explain_parameters',
    'get_reviewer_views',
    'get_trim',
    'guide_candidates',
    'make_checklist',
    'search_cars',
  ]);
  for (const def of TOOL_DEFINITIONS) {
    assert.equal(def.type, 'function');
    assert.ok(def.function.description.length > 0);
    assert.equal(typeof def.function.parameters, 'object');
  }
});

test('executeTool：七个工具都返回数据且无倾向字段', () => {
  const dataset = loadDataset();
  const reviews = loadReviewDataset();
  const ctx = { dataset, reviews, siteUrl: 'https://example.com' };

  const guide = JSON.parse(executeTool('guide_candidates', { budget: '15-20', focus: 'range' }, ctx));
  assert.ok(guide.candidates.length >= 1);
  assert.ok(guide.candidates.every((c: any) => c.priceWan >= 15 && c.priceWan < 20));
  assert.ok(Array.isArray(guide.prioritizedGroups));
  assert.equal(guide.prioritizedGroups[0], 'charging');
  assert.equal(guide.total, guide.candidates.length);

  const search = JSON.parse(executeTool('search_cars', { query: '小米' }, ctx));
  assert.ok(search.total >= 1);
  assert.ok(search.returned >= 1);
  assert.ok(search.cars[0].page.startsWith('https://example.com/series/'));

  const id = search.cars[0].id;
  const trim = JSON.parse(executeTool('get_trim', { id }, ctx));
  assert.equal(trim.id, id);
  assert.ok(trim.specs.price);
  assert.ok(trim.specs.price.label && trim.specs.price.display && trim.specs.price.raw !== undefined);
  assert.ok(['core', 'full'].includes(trim.coverage));
  assert.ok(trim.sources.length >= 1);
  assert.ok(trim.page.includes(id));

  const ids = dataset.trims.slice(0, 2).map((t) => t.id);
  const cmp = JSON.parse(executeTool('compare_trims', { ids }, ctx));
  assert.equal(cmp.trims.length, 2);
  assert.ok(cmp.sections.length >= 1);
  assert.ok(cmp.sections.every((s: any) => s.rows.every((r: any) => r.differs === true)));
  assert.equal(JSON.stringify(cmp).includes('"best"'), false);
  assert.equal(JSON.stringify(cmp).includes('"facts"'), false);

  const explained = JSON.parse(executeTool('explain_parameters', { keys: ['cltcRange'] }, ctx));
  assert.equal(explained.length, 1);
  assert.equal(explained[0].key, 'cltcRange');
  assert.ok(explained[0].label && explained[0].definition && explained[0].measurement && explained[0].impact);

  const checklist = JSON.parse(executeTool('make_checklist', { trimId: id }, ctx));
  assert.equal(checklist.trim.id, id);
  assert.equal(checklist.sections.length, 6);
  assert.ok(checklist.sections.every((s: any) => s.title && s.items.length >= 1));

  const target = reviews.seriesReviews.find((sr) => sr.reviews.some((r) => r.points.length > 0));
  assert.ok(target);
  const views = JSON.parse(executeTool('get_reviewer_views', { series: target.seriesSlug }, ctx));
  assert.equal(views.status, 'ok');
  assert.ok(views.usage.includes('原文链接'));
  assert.equal(JSON.stringify(views).includes('"rating"'), false);
});

test('executeTool：未知工具与非法参数返回 error JSON 而非抛出', () => {
  const ctx = { dataset: loadDataset(), reviews: loadReviewDataset(), siteUrl: 'https://example.com' };
  const unknown = JSON.parse(executeTool('no_such_tool', {}, ctx));
  assert.match(unknown.error, /未知工具/);

  for (const [name, args] of [
    ['guide_candidates', {}],
    ['guide_candidates', { budget: '999' }],
    ['search_cars', { query: 123 }],
    ['get_trim', { id: 'not-exist' }],
    ['compare_trims', { ids: ['only-one'] }],
    ['compare_trims', { ids: ['not-exist-a', 'not-exist-b'] }],
    ['make_checklist', {}],
    ['make_checklist', { trimId: 'not-exist' }],
    ['get_reviewer_views', {}],
    ['get_reviewer_views', { series: 'li-l6', dimension: 'bad' }],
  ] as Array<[string, Record<string, unknown>]>) {
    const result = JSON.parse(executeTool(name, args, ctx));
    assert.equal(typeof result.error, 'string', `${name} 非法参数应返回 error`);
  }
});

test('loadSettings：缺任一 LLM 变量时 llm 为 null，齐全时归一化 baseUrl', () => {
  const defaultSettings = loadSettings({});
  assert.equal(defaultSettings.llm, null);
  assert.equal(defaultSettings.allowedOrigin, null);
  assert.equal(defaultSettings.trustProxy, false);
  assert.equal(defaultSettings.maxBodyBytes, 65536);
  assert.equal(defaultSettings.maxMessages, 20);
  assert.equal(defaultSettings.maxMessageChars, 4000);
  assert.equal(defaultSettings.maxToolRounds, 6);
  assert.equal(defaultSettings.requestTimeoutMs, 60000);
  assert.equal(defaultSettings.rateLimitPerMinute, 20);

  for (const partial of [
    { LLM_BASE_URL: 'https://api.example/v1', LLM_API_KEY: 'k' },
    { LLM_BASE_URL: 'https://api.example/v1', LLM_MODEL: 'm' },
    { LLM_API_KEY: 'k', LLM_MODEL: 'm' },
  ]) {
    assert.equal(loadSettings(partial).llm, null);
  }

  const full = loadSettings({
    LLM_BASE_URL: 'https://api.example/v1/',
    LLM_API_KEY: 'secret',
    LLM_MODEL: 'model-x',
    ALLOWED_ORIGIN: ' https://car.example ',
    TRUST_PROXY: '1',
    MAX_TOOL_ROUNDS: '3',
    RATE_LIMIT_PER_MINUTE: '5',
    MAX_BODY_BYTES: 'bad',
  });
  assert.deepEqual(full.llm, { baseUrl: 'https://api.example/v1', apiKey: 'secret', model: 'model-x' });
  assert.equal(full.allowedOrigin, 'https://car.example');
  assert.equal(full.trustProxy, true);
  assert.equal(full.maxToolRounds, 3);
  assert.equal(full.rateLimitPerMinute, 5);
  assert.equal(full.maxBodyBytes, 65536);
});
