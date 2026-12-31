import { mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import {
  loadDataset,
  compareTrims,
  buildIndex,
  validateDataset,
  formatValue,
  FIELD_MAP,
  FIELDS,
  GROUP_LABELS,
  GLOSSARY,
  DATA_DIR,
  loadReviewDataset,
  validateReviews,
  buildSeriesReviewView,
  type FieldGroup,
  type CompareResult,
  type LoadedSeries,
  type LoadedTrim,
  type Source,
  type Dataset,
  type SeriesReviewView,
} from '@carcompare/data';
import { loadPopularPairs } from './popular.js';
import { buildReviewIndex, renderReviewerViewsSection } from './reviews.js';
import { renderAssistantPageBody } from './assistant-page.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, '..');
const DIST = process.env.WEB_DIST?.trim()
  ? resolve(process.env.WEB_DIST)
  : join(WEB_ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://carcompare.example').replace(/\/$/, '');
const CHAT_API_URL = process.env.CHAT_API_URL?.trim() || '';
const CHAT_ENABLED = CHAT_API_URL !== '';
const ASSISTANT_NAV_LINK = CHAT_ENABLED
  ? `      <a href="/assistant.html">问车参</a>\n`
  : '';

interface PopularPair {
  a: LoadedTrim;
  b: LoadedTrim;
  /** 对比页与对比 API 的公共路径段：<a>-vs-<b> */
  slug: string;
}

function resolvePopularPairs(dataset: Dataset): PopularPair[] {
  const trimById = new Map(dataset.trims.map((t) => [t.id, t]));
  const pairs = loadPopularPairs(join(DATA_DIR, 'popular-compares.json'), new Set(trimById.keys()));
  return pairs.map(([a, b]) => ({
    a: trimById.get(a)!,
    b: trimById.get(b)!,
    slug: `${a}-vs-${b}`,
  }));
}

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

const SOURCE_TYPE_LABELS: Record<Source['type'], string> = {
  miit: '工信部公告',
  official: '品牌官网',
};

function fieldLabel(key: string, value: unknown): string {
  const field = FIELD_MAP.get(key);
  if (!field) return value === null || value === undefined ? '—' : String(value);
  return formatValue(field, value as never);
}

function fieldLink(key: string, text: string): string {
  return `<a href="/dictionary.html#field-${esc(key)}">${esc(text)}</a>`;
}

function latestDate(sources: Source[]): string {
  const dates = sources.map((s) => s.retrievedAt).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : '';
}

function layout(opts: {
  title: string;
  description: string;
  path: string;
  body: string;
  jsonLd?: unknown[];
  scripts?: string[];
  headExtra?: string;
  noindex?: boolean;
}): string {
  const fullTitle = opts.title.includes('车参') ? opts.title : `${opts.title} - 车参 CarCompare`;
  const canonical = `${SITE_URL}${opts.path}`;
  const ld = (opts.jsonLd ?? [])
    .map((item) => `<script type="application/ld+json">${JSON.stringify(item).replace(/</g, '\\u003c')}</script>`)
    .join('\n');
  const scripts = (opts.scripts ?? []).map((src) => `<script src="${src}" defer></script>`).join('\n');
  const robots = opts.noindex ? '<meta name="robots" content="noindex">\n' : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(opts.description)}">
${robots}<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230d6b57'/%3E%3Ctext x='16' y='22' font-size='17' text-anchor='middle' fill='white' font-family='sans-serif'%3E车%3C/text%3E%3C/svg%3E">
<link rel="stylesheet" href="/assets/style.css">
${ld}
${scripts}
${opts.headExtra ?? ''}
</head>
<body>
<header class="site">
  <div class="wrap">
    <a class="brand" href="/">车参<span> CarCompare</span></a>
    <nav class="site">
      <a href="/#series">按车系浏览</a>
      <a href="/#trims">全部配置</a>
      <a href="/#popular">热门对比</a>
      <a href="/guide.html">新手选车</a>
      <a href="/shortlist.html">我的候选</a>
      <a href="/compare/local.html">本地对比</a>
      <a href="/dictionary.html">参数解读</a>
${ASSISTANT_NAV_LINK}      <a href="/api/cars.json">数据 API</a>
    </nav>
  </div>
</header>
<main class="wrap">
${opts.body}
</main>
<footer class="site">
  <div class="wrap">
    <span>车参 CarCompare · 参数来自品牌官网、工信部公告等公开信息，采集日期见各页来源。</span>
    <span>仅提供客观参数对比，不提供报价与销售线索收集；价格与配置请以官方最新公布为准。</span>
  </div>
</footer>
</body>
</html>
`;
}

function renderSources(trim: LoadedTrim): string {
  const sources = trim.sources.filter((s) => trim.sourceIds.includes(s.id));
  const items = sources
    .map(
      (s) =>
        `<li><span class="source-type">${esc(SOURCE_TYPE_LABELS[s.type] ?? s.type)}</span><a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.title)}</a> <span class="muted">· 采集于 ${esc(s.retrievedAt)}</span></li>`
    )
    .join('');
  return `<div class="sources" id="sources-${esc(trim.id)}">
    <strong>${esc(trim.brand)} ${esc(trim.series)} ${esc(trim.name)} 来源</strong>
    <ul>${items}</ul>
  </div>`;
}

function renderCompareTable(result: CompareResult, opts: { linkSeries?: boolean } = {}): string {
  const colCount = result.trims.length + 1;
  const headerCells = result.trims
    .map((t) => {
      const text = `${t.brand} ${t.series}<br><span class="muted">${esc(t.name)}</span>`;
      const inner = opts.linkSeries
        ? `<a href="/series/${esc(t.seriesSlug)}.html">${esc(t.brand)} ${esc(t.series)}</a><br><span class="muted">${esc(t.name)}</span>`
        : text;
      return `<th>${inner}</th>`;
    })
    .join('');

  const groups = result.sections
    .map((section) => {
      const rows = section.rows
        .map((row) => {
          const isNum = FIELD_MAP.get(row.key)?.type === 'number';
          const cells = row.cells
            .map((c) => `<td class="${isNum ? 'num' : ''}">${esc(c.display)}</td>`)
            .join('');
          return `<tr data-differs="${row.differs ? 1 : 0}"><td>${fieldLink(row.key, row.label)}${row.unit ? `（${esc(row.unit)}）` : ''}</td>${cells}</tr>`;
        })
        .join('\n');
      return `<tbody>
<tr class="group-row"><th colspan="${colCount}">${esc(section.label)}</th></tr>
${rows}
</tbody>`;
    })
    .join('\n');

  return `<div class="table-wrap">
<table class="compare-table" id="compare-table">
<thead><tr><th>参数</th>${headerCells}</tr></thead>
${groups}
</table>
</div>`;
}

function renderIndexPage(dataset: Dataset, popularPairs: PopularPair[]): string {
  const index = buildIndex(dataset);
  const allSources = dataset.series.flatMap((s) => s.sources);
  const updated = latestDate(allSources);

  const seriesCards = dataset.series
    .map((s) => {
      const trims = s.trims;
      const prices = trims
        .map((t) => t.specs.price)
        .filter((p): p is number => typeof p === 'number')
        .sort((a, b) => a - b);
      const energies = [...new Set(trims.map((t) => fieldLabel('energyType', t.specs.energyType)))];
      const range = prices.length ? `${prices[0]}–${prices[prices.length - 1]} 万元` : '—';
      const tags = energies.map((e) => `<span class="tag">${esc(e)}</span>`).join('');
      return `<a class="series-card" href="/series/${esc(s.slug)}.html">
  <h3>${esc(s.brand)} ${esc(s.series)}</h3>
  <div class="sub">${trims.length} 个配置 · ${esc(range)}</div>
  <div class="tags">${tags}</div>
</a>`;
    })
    .join('\n');

  const rows = index
    .map((it) => {
      const href = `/series/${esc(it.seriesSlug)}.html#trim-${esc(it.id)}`;
      return `<tr>
<td><a href="${href}">${esc(it.brand)} ${esc(it.series)}</a> <span class="muted">${esc(it.name)}</span></td>
<td class="num">${esc(fieldLabel('price', it.price))}</td>
<td>${esc(fieldLabel('energyType', it.energyType))}</td>
<td>${esc(fieldLabel('level', it.level))}</td>
<td class="num">${esc(fieldLabel('cltcRange', it.cltcRange))}</td>
<td class="num">${esc(fieldLabel('zeroTo100', it.zeroTo100))}</td>
<td>${esc(fieldLabel('driveType', it.driveType))}</td>
</tr>`;
    })
    .join('\n');

  const popularPills = popularPairs
    .map(
      ({ a, b, slug }) =>
        `<a class="pill" href="/compare/${esc(slug)}.html">${esc(a.brand)} ${esc(a.series)} ${esc(a.name)} vs ${esc(b.brand)} ${esc(b.series)} ${esc(b.name)}</a>`
    )
    .join('');

  const energyField = FIELD_MAP.get('energyType');
  const energyOptions = Object.entries(energyField?.options ?? {})
    .map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`)
    .join('');

  const body = `<section class="hero">
  <h1>15–30 万新能源车参数对比</h1>
  <p>按统一口径整理品牌官网与工信部公告的公开参数，每个配置标明来源与采集日期；对比结论只陈述数据差异，不做主观推荐。</p>
  <div class="meta"><span>已收录 ${dataset.series.length} 个车系 · ${dataset.trims.length} 个配置</span><span>最近采集日期：${esc(updated)}</span></div>
</section>

<section class="panel">
  <div class="filters">
    <label class="field grow">关键词
      <input id="f-query" type="search" placeholder="搜索品牌、车系或配置">
    </label>
    <label class="field">能源类型
      <select id="f-energy"><option value="">全部</option>${energyOptions}</select>
    </label>
    <label class="field">预算上限
      <select id="f-max-price">
        <option value="">不限</option>
        <option value="20">20 万元以内</option>
        <option value="25">25 万元以内</option>
        <option value="30">30 万元以内</option>
      </select>
    </label>
    <label class="field">排序
      <select id="f-sort">
        <option value="">默认</option>
        <option value="price_asc">价格从低到高</option>
        <option value="price_desc">价格从高到低</option>
        <option value="range_desc">续航从长到短</option>
        <option value="accel_asc">加速从快到慢</option>
      </select>
    </label>
    <span class="count" id="result-count">共 ${dataset.trims.length} 个配置</span>
  </div>
</section>

<h2 class="section-title" id="series">按车系浏览</h2>
<div class="series-grid">
${seriesCards}
</div>

<h2 class="section-title" id="trims">全部配置</h2>
<div class="panel table-wrap">
<table>
<thead><tr><th>车型配置</th><th class="num">指导价</th><th>能源类型</th><th>级别</th><th class="num">CLTC 纯电续航</th><th class="num">0-100km/h</th><th>驱动形式</th></tr></thead>
<tbody id="trim-rows">
${rows}
</tbody>
</table>
</div>

<h2 class="section-title" id="popular">热门对比</h2>
<div class="pills">${popularPills}</div>

<section class="panel sources">
  <strong>数据来源与更新</strong>
  <p>所有参数均来自品牌官网配置表、工信部公告等公开信息，每页底部列出来源链接与采集日期。数据为人工整理，可能存在滞后；如与官方信息不一致，以官方最新公布为准。本站不收集手机号、不提供询价或销售线索服务。</p>
</section>`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: '车参 CarCompare',
      url: SITE_URL,
      description: '15–30 万新能源车公开参数对比数据',
    },
  ];

  const carsJson = JSON.stringify(index).replace(/</g, '\\u003c');
  return layout({
    title: '车参 CarCompare - 15-30万新能源车参数对比',
    description: `收录 ${dataset.series.length} 个主流车系、${dataset.trims.length} 个配置的公开参数对比，标注来源与采集日期，覆盖续航、补能、动力、底盘与智能配置。`,
    path: '/',
    body,
    jsonLd,
    scripts: ['/assets/app.js'],
    headExtra: `<script type="application/json" id="cars-data">${carsJson}</script>`,
  });
}

function renderSeriesPage(
  series: LoadedSeries,
  dataset: Dataset,
  popularPairs: PopularPair[],
  reviewView: SeriesReviewView
): string {
  const trims = series.trims.map((t) => dataset.trims.find((d) => d.id === t.id)!);
  const prices = trims
    .map((t) => t.specs.price)
    .filter((p): p is number => typeof p === 'number')
    .sort((a, b) => a - b);
  const priceRange = prices.length ? `${prices[0]}–${prices[prices.length - 1]} 万元` : '—';
  const updated = latestDate(series.sources);
  const compareResult = trims.length >= 2 ? compareTrims(trims) : null;

  const cards = trims
    .map((t) => {
      const items: Array<[string, string]> = [
        ['price', fieldLabel('price', t.specs.price)],
        ['cltcRange', fieldLabel('cltcRange', t.specs.cltcRange)],
        ['batteryCapacity', fieldLabel('batteryCapacity', t.specs.batteryCapacity)],
        ['motorPower', fieldLabel('motorPower', t.specs.motorPower)],
        ['zeroTo100', fieldLabel('zeroTo100', t.specs.zeroTo100)],
        ['driveType', fieldLabel('driveType', t.specs.driveType)],
      ];
      const dl = items
        .map(([k, v]) => `<dt>${fieldLink(k, FIELD_MAP.get(k)?.label ?? k)}</dt><dd>${esc(v)}</dd>`)
        .join('');
      return `<div class="trim-card" id="trim-${esc(t.id)}">
  <h3>${esc(t.name)}</h3>
  <div class="price">${esc(fieldLabel('price', t.specs.price))}</div>
  <dl>${dl}</dl>
  <div class="candidate-control">
    <button class="add-candidate" type="button" data-trim-id="${esc(t.id)}">加入候选</button>
    <span class="candidate-msg" role="status"></span>
  </div>
</div>`;
    })
    .join('\n');

  // 与其他车系的精选对比入口（仅指向实际生成的静态对比页）
  const otherLinks = popularPairs
    .map(({ a, b, slug }) => {
      if (a.seriesSlug === series.slug && b.seriesSlug !== series.slug) {
        return `<a class="pill" href="/compare/${esc(slug)}.html">对比 ${esc(b.brand)} ${esc(b.series)} ${esc(b.name)}</a>`;
      }
      if (b.seriesSlug === series.slug && a.seriesSlug !== series.slug) {
        return `<a class="pill" href="/compare/${esc(slug)}.html">对比 ${esc(a.brand)} ${esc(a.series)} ${esc(a.name)}</a>`;
      }
      return '';
    })
    .filter(Boolean)
    .join('');
  const otherSeriesSection = otherLinks
    ? `<h2 class="section-title">对比其他车系</h2>
<div class="pills">${otherLinks}</div>

`
    : '';

  const inSeriesCompare = compareResult
    ? `<h2 class="section-title" id="compare">${esc(series.brand)} ${esc(series.series)} 配置对比</h2>
<label class="toggle"><input type="checkbox" id="diff-only"> 仅看差异项</label>
<div class="panel table-wrap" style="padding:0;overflow-x:auto">
${renderCompareTable(compareResult)}
</div>`
    : '';

  const sourceList = series.sources
    .map(
      (s) =>
        `<li><span class="source-type">${esc(SOURCE_TYPE_LABELS[s.type] ?? s.type)}</span><a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.title)}</a> <span class="muted">· 采集于 ${esc(s.retrievedAt)}</span></li>`
    )
    .join('');

  const reviewSection = renderReviewerViewsSection(reviewView);
  const reviewMetaLink = reviewSection
    ? `<a href="#reviewer-views">车评人怎么看</a>`
    : '';
  const assistantMetaLink = CHAT_ENABLED
    ? `<a class="pill" href="/assistant.html">问车参助手</a>`
    : '';

  const body = `<section class="hero">
  <h1>${esc(series.brand)} ${esc(series.series)} 参数配置与对比</h1>
  <p>${esc(series.brand)} ${esc(series.series)} 共 ${trims.length} 个在售配置，指导价 ${esc(priceRange)}。以下参数来自品牌官网与工信部公告，采集日期 ${esc(updated)}。</p>
  <div class="meta"><span>${trims.length} 个配置</span><span>最近采集：${esc(updated)}</span>${reviewMetaLink}${assistantMetaLink}</div>
</section>

<div class="trim-cards">
${cards}
</div>

${otherSeriesSection}${inSeriesCompare}

${reviewSection ? `${reviewSection}\n\n` : ''}<h2 class="section-title">参数来源</h2>
<section class="panel sources">
  <ul>${sourceList}</ul>
</section>`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${series.brand} ${series.series} 配置列表`,
      itemListElement: trims.map((t, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Car',
          name: `${series.brand} ${series.series} ${t.name}`,
          brand: { '@type': 'Brand', name: series.brand },
          model: series.series,
          vehicleConfiguration: t.name,
          offers: {
            '@type': 'Offer',
            price: t.specs.price,
            priceCurrency: 'CNY',
          },
        },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '首页', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: `${series.brand} ${series.series}`, item: `${SITE_URL}/series/${series.slug}.html` },
      ],
    },
  ];

  return layout({
    title: `${series.brand} ${series.series} 参数配置与对比`,
    description: `${series.brand} ${series.series} ${trims.length} 个配置公开参数对比：指导价 ${priceRange}，覆盖续航、电池、动力、底盘、智驾与座舱配置，附来源与采集日期。`,
    path: `/series/${series.slug}.html`,
    body,
    jsonLd,
    scripts: ['/assets/app.js'],
  });
}

function renderComparePage(
  a: LoadedTrim,
  b: LoadedTrim,
  result: CompareResult,
  popularPairs: PopularPair[]
): string {
  const sources = `${renderSources(a)}${renderSources(b)}`;

  const currentSlug = `${a.id}-vs-${b.id}`;
  const relatedPills = popularPairs
    .filter(({ slug }) => slug !== currentSlug)
    .map(({ a: pai, b: pbi, slug }) => {
      if (pai.id !== a.id && pai.id !== b.id && pbi.id !== a.id && pbi.id !== b.id) return '';
      const other = pai.id === a.id || pai.id === b.id ? pbi : pai;
      return `<a class="pill" href="/compare/${esc(slug)}.html">对比 ${esc(other.brand)} ${esc(other.series)} ${esc(other.name)}</a>`;
    })
    .filter(Boolean)
    .join('');
  const relatedSection = relatedPills
    ? `<h2 class="section-title">扩展对比</h2>
<div class="pills">${relatedPills}</div>

`
    : '';

  const body = `<section class="hero">
  <p class="muted"><a href="/series/${esc(a.seriesSlug)}.html">${esc(a.brand)} ${esc(a.series)}</a> 对比 <a href="/series/${esc(b.seriesSlug)}.html">${esc(b.brand)} ${esc(b.series)}</a></p>
  <h1>${esc(a.brand)} ${esc(a.series)} ${esc(a.name)} vs ${esc(b.brand)} ${esc(b.series)} ${esc(b.name)}</h1>
  <p>基于公开参数的逐项并列对比，只展示各配置的数值与差异，未标注优劣；缺失的字段显示“—”，具体配置与价格以官方最新公布为准。</p>
</section>

<label class="toggle"><input type="checkbox" id="diff-only"> 仅看差异项</label>
<div class="panel table-wrap" style="padding:0;overflow-x:auto">
${renderCompareTable(result, { linkSeries: true })}
</div>

${relatedSection}<h2 class="section-title">数据来源</h2>
<section class="panel sources">
  ${sources}
</section>`;

  const ldItems = [a, b].map((t) => {
    const props = ['price', 'cltcRange', 'motorPower', 'batteryCapacity', 'zeroTo100', 'fastChargePower']
      .filter((k) => t.specs[k] !== undefined)
      .map((k) => ({
        '@type': 'PropertyValue',
        name: FIELD_MAP.get(k)?.label ?? k,
        value: fieldLabel(k, t.specs[k]),
      }));
    return {
      '@type': 'Car',
      name: `${t.brand} ${t.series} ${t.name}`,
      brand: { '@type': 'Brand', name: t.brand },
      model: t.series,
      offers: { '@type': 'Offer', price: t.specs.price, priceCurrency: 'CNY' },
      additionalProperty: props,
    };
  });

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${a.brand} ${a.series} ${a.name} 对比 ${b.brand} ${b.series} ${b.name}`,
      itemListElement: ldItems.map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })),
    },
  ];

  return layout({
    title: `${a.series} ${a.name} 对比 ${b.series} ${b.name}`,
    description: `${a.brand} ${a.series} ${a.name} 与 ${b.brand} ${b.series} ${b.name} 参数对比：指导价、续航、电池、动力、补能、底盘、智驾与座舱配置逐项差异，附数据来源。`,
    path: `/compare/${a.id}-vs-${b.id}.html`,
    body,
    jsonLd,
    scripts: ['/assets/app.js'],
  });
}

function renderDictionaryPage(): string {
  const groupOrder: FieldGroup[] = [];
  for (const f of FIELDS) {
    if (!groupOrder.includes(f.group)) groupOrder.push(f.group);
  }

  const navLinks = groupOrder
    .map((g) => `<a class="pill" href="#group-${esc(g)}">${esc(GROUP_LABELS[g])}</a>`)
    .join('');

  const sections = groupOrder
    .map((g) => {
      const fields = FIELDS.filter((f) => f.group === g);
      const entries = fields
        .map((f) => {
          const entry = GLOSSARY[f.key];
          const unitLine = f.unit ? `<dt>单位</dt><dd>${esc(f.unit)}</dd>` : '';
          return `<article class="glossary-entry" id="field-${esc(f.key)}">
  <h3>${esc(entry?.label ?? f.label)}</h3>
  <dl>
    <dt>定义</dt><dd>${esc(entry?.definition ?? '')}</dd>
    ${unitLine}
    <dt>测量口径</dt><dd>${esc(entry?.measurement ?? '')}</dd>
    <dt>对用车的影响</dt><dd>${esc(entry?.impact ?? '')}</dd>
  </dl>
</article>`;
        })
        .join('\n');
      return `<section class="glossary-group" id="group-${esc(g)}">
  <h2 class="section-title">${esc(GROUP_LABELS[g])}</h2>
  <div class="glossary-list">
${entries}
  </div>
</section>`;
    })
    .join('\n');

  const body = `<section class="hero">
  <h1>参数解读词典</h1>
  <p>逐个说明车参对比字段的定义、单位与测量口径，以及它影响哪些用车体验。只陈述事实，不做优劣评价与购买判断。</p>
  <div class="meta"><span>共 ${FIELDS.length} 个字段 · ${groupOrder.length} 个分组</span></div>
</section>

<nav class="pills glossary-nav">${navLinks}</nav>

${sections}`;

  return layout({
    title: '参数解读词典',
    description: '新能源车参数解读：逐项说明价格、续航、电池、动力、补能、底盘、智驾与座舱字段的定义、测量口径与用车影响。',
    path: '/dictionary.html',
    body,
  });
}

function renderGuidePage(): string {
  const body = `<section class="hero">
  <h1>新手选车</h1>
  <p>按预算、车身类型、能源类型、座位数等硬条件筛选公开参数，只列出符合条件的配置，不排序、不打分。选择「在意的参数分组」只会调整结果页的参数分组展示顺序，不影响筛选结果。</p>
  <div class="meta">
    <a class="pill" href="/dictionary.html">看不懂参数？查看参数解读词典</a>
    <a class="pill" href="/shortlist.html">查看我的候选</a>${CHAT_ENABLED ? '\n    <a class="pill" href="/assistant.html">问车参：让助手按条件帮你筛选</a>' : ''}
  </div>
</section>

<form id="guide-form" class="panel guide-form" novalidate>
  <div class="filters guide-filters">
    <label class="field">预算区间（必选）
      <select id="g-budget" name="budget">
        <option value="">请选择</option>
        <option value="15-20">15–20 万元</option>
        <option value="20-25">20–25 万元</option>
        <option value="25-30">25–30 万元</option>
      </select>
    </label>
    <label class="field">车身类型
      <select id="g-body" name="body">
        <option value="">不限</option>
        <option value="suv">SUV</option>
        <option value="sedan">轿车</option>
        <option value="mpv">MPV</option>
      </select>
    </label>
    <label class="field">能源类型
      <select id="g-energy" name="energy">
        <option value="">不限</option>
        <option value="bev">纯电</option>
        <option value="phev">插电混动</option>
        <option value="erev">增程式</option>
      </select>
    </label>
    <label class="field">座位数
      <select id="g-seats" name="seats">
        <option value="">不限</option>
        <option value="5">5 座</option>
        <option value="6">6 座</option>
        <option value="7">7 座</option>
      </select>
    </label>
    <label class="field">在意的参数分组（只调整分组顺序）
      <select id="g-focus" name="focus">
        <option value="">不限（基础顺序）</option>
        <option value="space">空间</option>
        <option value="range">续航与补能</option>
        <option value="smart">智能驾驶</option>
        <option value="comfort">座舱与舒适</option>
        <option value="power">动力</option>
      </select>
    </label>
  </div>
  <p class="muted guide-hint">预算按指导价筛选：15–20 万元含 15 万不含 20 万，20–25 万元含 20 万不含 25 万，25–30 万元含 25 万与 30 万。选择条件后网址会自动更新，可复制分享。</p>
  <noscript><p class="muted">需要启用 JavaScript 才能使用引导筛选。</p></noscript>
</form>

<section id="guide-results" class="guide-results">
  <p class="muted">请选择预算区间后查看符合条件的配置。</p>
</section>`;

  return layout({
    title: '新手选车',
    description: '按预算、车身、能源与座位等硬条件筛选 15–30 万新能源车配置，不排序、不打分，并可按在意项调整参数分组展示顺序。',
    path: '/guide.html',
    body,
    scripts: ['/assets/app.js'],
  });
}

function renderShortlistPage(): string {
  const body = `<section class="hero">
  <h1>我的候选清单</h1>
  <p>候选只保存在当前浏览器本地，不上传服务器，也不需要账号；最多保存 4 个配置。可随时移除，或在下方查看每个候选的到店确认清单并打印。</p>
  <div class="meta">
    <a class="pill" href="/guide.html">去新手选车</a>
  </div>
</section>

<div class="shortlist-actions no-print">
  <a id="shortlist-compare" class="button" href="/compare/local.html" aria-disabled="true">并排对比所选配置</a>
  <span id="shortlist-compare-hint" class="muted" role="status">至少选择 2 个配置后可并排对比。</span>
  <button id="print-checklist" class="button secondary" type="button">打印到店确认清单</button>
</div>
<p id="shortlist-notice" class="muted" role="status"></p>

<section id="shortlist-list" class="shortlist-list">
  <p class="muted">正在读取本地候选清单…</p>
</section>
<noscript><p class="muted">需要启用 JavaScript 才能读取本地候选清单。</p></noscript>`;

  return layout({
    title: '我的候选清单',
    description: '浏览器本地保存的候选配置，并排对比并生成了到店确认清单，可打印。',
    path: '/shortlist.html',
    body,
    scripts: ['/assets/app.js'],
    noindex: true,
  });
}

function renderLocalComparePage(): string {
  const body = `<section class="hero">
  <h1>本地对比</h1>
  <p>并排对比 2–4 个所选配置的公开参数，只并列数值与差异，不标注优劣；缺失的参数显示“—”。点击参数名可查看参数解读词典。</p>
  <div class="meta">
    <a class="pill" href="/shortlist.html">返回我的候选</a>
    <span class="muted">最多同时对比 4 个配置</span>
  </div>
</section>

<p id="local-compare-status" class="panel local-compare-status" role="status">正在读取对比配置…</p>
<div id="local-compare-wrap" hidden>
  <div class="local-compare-toolbar no-print">
    <label class="toggle"><input type="checkbox" id="diff-only"> 仅看差异项</label>
  </div>
  <div id="local-compare-table" class="panel table-wrap"></div>
</div>
<noscript><p class="muted">需要启用 JavaScript 才能渲染本地对比。</p></noscript>`;

  return layout({
    title: '本地对比',
    description: '在浏览器本地并排对比 2–4 个所选配置的公开参数与差异，不标注优劣。',
    path: '/compare/local.html',
    body,
    scripts: ['/assets/app.js'],
    noindex: true,
  });
}

function writeFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
}

async function main(): Promise<void> {
  const dataset = loadDataset();
  const issues = validateDataset(dataset.series).filter((i) => i.level === 'error');
  if (issues.length > 0) {
    console.error(`数据校验失败，发现 ${issues.length} 个错误，请先运行 npm run validate`);
    process.exit(1);
  }
  if (dataset.trims.length === 0) {
    console.error('没有可生成的数据，data/series/*.yaml 为空');
    process.exit(1);
  }

  const reviewData = loadReviewDataset();
  const reviewIssues = validateReviews(
    reviewData,
    new Set(dataset.series.map((s) => s.slug))
  ).filter((i) => i.level === 'error');
  if (reviewIssues.length > 0) {
    console.error(`车评人观点校验失败，发现 ${reviewIssues.length} 个错误，请先运行 npm run validate`);
    process.exit(1);
  }

  const popularPairs = resolvePopularPairs(dataset);
  const generatedAt = new Date().toISOString().slice(0, 10);

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(join(DIST, 'assets'), { recursive: true });

  // 首页
  writeFile(join(DIST, 'index.html'), renderIndexPage(dataset, popularPairs));

  // 参数解读词典页
  writeFile(join(DIST, 'dictionary.html'), renderDictionaryPage());

  // 引导、候选清单与本地对比壳页
  writeFile(join(DIST, 'guide.html'), renderGuidePage());
  writeFile(join(DIST, 'shortlist.html'), renderShortlistPage());
  writeFile(join(DIST, 'compare', 'local.html'), renderLocalComparePage());

  // 站内对话助手页：仅在构建时设置 CHAT_API_URL 才生成
  if (CHAT_ENABLED) {
    writeFile(
      join(DIST, 'assistant.html'),
      layout({
        title: '问车参',
        description: '基于车参公开参数与车评人观点出处的选车对话助手，不评分、不排名、不推荐购买哪辆。',
        path: '/assistant.html',
        body: renderAssistantPageBody(CHAT_API_URL),
        scripts: ['/assets/assistant.js'],
        noindex: true,
      })
    );
  }

  // 车系页
  for (const s of dataset.series) {
    const seriesRef = { slug: s.slug, brand: s.brand, series: s.series };
    const seriesReviews = reviewData.seriesReviews.find((sr) => sr.seriesSlug === s.slug);
    const reviewView = buildSeriesReviewView(seriesRef, seriesReviews, reviewData.reviewers);
    writeFile(
      join(DIST, 'series', `${s.slug}.html`),
      renderSeriesPage(s, dataset, popularPairs, reviewView)
    );
    writeFile(
      join(DIST, 'api', 'series', `${s.slug}.json`),
      JSON.stringify(
        {
          slug: s.slug,
          brand: s.brand,
          series: s.series,
          coverage: s.coverage,
          sources: s.sources,
          trims: s.trims,
        },
        null,
        2
      )
    );
    writeFile(
      join(DIST, 'api', 'reviews', `${s.slug}.json`),
      JSON.stringify(reviewView, null, 2)
    );
  }

  writeFile(
    join(DIST, 'api', 'reviews', 'index.json'),
    JSON.stringify(
      buildReviewIndex(
        dataset.series.map((s) => ({ slug: s.slug, brand: s.brand, series: s.series })),
        reviewData,
        generatedAt
      ),
      null,
      2
    )
  );

  // 精选对比页：只生成 data/popular-compares.json 中列出的对
  const trims = dataset.trims;
  let compareCount = 0;
  for (const { a, b, slug } of popularPairs) {
    const result = compareTrims([a, b]);
    writeFile(join(DIST, 'compare', `${slug}.html`), renderComparePage(a, b, result, popularPairs));
    const sources: Record<string, Source[]> = {};
    for (const t of [a, b]) {
      sources[t.id] = t.sources.filter((s) => t.sourceIds.includes(s.id));
    }
    writeFile(
      join(DIST, 'api', 'compare', `${slug}.json`),
      JSON.stringify(
        {
          pair: [a.id, b.id],
          generatedAt,
          trims: result.trims,
          sections: result.sections,
          sources,
        },
        null,
        2
      )
    );
    compareCount++;
  }

  // 静态 API
  writeFile(
    join(DIST, 'api', 'cars.json'),
    JSON.stringify(
      {
        generatedAt,
        count: trims.length,
        cars: buildIndex(dataset),
      },
      null,
      2
    )
  );

  // 全量配置 API：供浏览器本地筛选、候选清单与本地对比使用
  writeFile(
    join(DIST, 'api', 'trims.json'),
    JSON.stringify({ generatedAt, trims }, null, 2)
  );

  // 资源
  copyFileSync(join(WEB_ROOT, 'src', 'style.css'), join(DIST, 'assets', 'style.css'));
  await build({
    entryPoints: [join(WEB_ROOT, 'client', 'app.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    outfile: join(DIST, 'assets', 'app.js'),
    logLevel: 'warning',
  });
  if (CHAT_ENABLED) {
    await build({
      entryPoints: [join(WEB_ROOT, 'client', 'assistant.ts')],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      minify: true,
      outfile: join(DIST, 'assets', 'assistant.js'),
      logLevel: 'warning',
    });
  }

  // sitemap 与 robots（对比页只列精选静态页）
  const urls = [
    '/',
    '/guide.html',
    '/dictionary.html',
    ...dataset.series.map((s) => `/series/${s.slug}.html`),
    ...popularPairs.map(({ slug }) => `/compare/${slug}.html`),
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join('\n')}
</urlset>
`;
  writeFile(join(DIST, 'sitemap.xml'), sitemap);
  writeFile(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);

  console.log(
    `构建完成：${dataset.series.length} 个车系页，${compareCount} 个对比页，输出目录 ${DIST}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
