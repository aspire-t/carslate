# 车参车评人观点与选车助手 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为车参增加独立的车评人观点数据层、车系页观点区块与静态 API、MCP `get_reviewer_views` 工具，以及基于同一数据层的站内对话选车助手。

**Architecture:** 车评人观点放在独立的 `data/reviewers.yaml` 与 `data/reviews/<slug>.yaml`，由 `@carcompare/data` 的 review 模块加载、校验与查询；静态生成器据此生成车系页区块与 `/api/reviews/*.json`；MCP 与新的 `packages/assistant` 共用 review 查询纯逻辑；助手通过 OpenAI 兼容接口做工具调用，SSE 返回，不持久化对话。

**Tech Stack:** TypeScript、Node 20、`node:test`、tsx、esbuild、yaml、Node 内置 `http`/`fetch`。

**Spec:** `docs/superpowers/specs/2026-12-31-reviewer-views-and-assistant-design.md`

## Global Constraints

- 不表达倾向：不评分、不排名、不做好评率/综合结论、不写「最值得看/最推荐/值不值得」，观点只归属于具体车评人和原评测；页面与 MCP 输出不按倾向排序。
- 观点维度固定顺序：`space`（空间）、`range`（续航补能）、`smart`（智驾）、`comfort`（舒适座舱）、`power`（动力驾驶）、`other`（其他）。
- 公开参数与参数 `sources` 仍只来自品牌官网（`official`）与工信部公告（`miit`）；车评人内容独立，不进入配置参数或参数来源；公开产物不得出现内部销量数据、销量数字与 `internal/sales`；第三方平台名只允许出现在车评人观点内容与原文链接中。
- 车评人观点每条转述不超过 80 个汉字，只存短转述 + 原评测链接，视频可带时间点；不内嵌视频、不存截图、不搬全文；时间点只展示，链接仍用原 URL。
- 首批名单 11 位（id 固定）：`chenzhen` 陈震（萝卜报告）、`hanlu` 韩路、`yyp` 颜宇鹏 YYP（大家车言论）、`38hao` 38号车评中心、`yuanqicong` 袁启聪、`wupei` 吴佩（吴佩频道）、`zengyingzhuo` 曾颖卓（极速拍档）、`xiadong` 夏东（夏东评车）、`dabiache` 大飙车、`xiaogang` 小刚学长、`dachao` 大超说车。
- 首批录入车系为当前现有的 5 个：`li-l6`、`onvo-l60`、`tesla-model-y`、`xiaomi-yu7`、`xpeng-g6`；只录实际存在的真实评测，不编造。
- 助手使用 OpenAI 兼容 `/chat/completions`；`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` 只在服务端读取，密钥不得出现在浏览器或静态产物；无账号、无持久化、不记录对话内容、不收集手机号/线索。
- 静态站点与 MCP 仍可独立无后端部署；只有助手需要 `packages/assistant` 服务。构建站点时只有设置 `CHAT_API_URL` 才生成 `/assistant.html` 与入口。
- 不新增自动抓取脚本作为公开数据来源；数据与代码改动后运行 `npm run validate`、`npm test`、`npm run typecheck`，站点改动后运行 `npm run build:web`。

## Review Focus

- 观点数据缺失/格式错误（空 `points`、非法平台或维度、文章带 `timestamp`、未知 `reviewerId`、超长转述）：校验器给出明确错误且不崩溃 —— Task 1 测试。
- `get_reviewer_views` 的关键词匹配：精确 slug、模糊匹配到多个车系、无匹配、车系无观点、指定维度无观点 —— Task 1/4 测试。
- 无观点车系与空维度：静态 API 输出空数组、车系页不渲染区块、不出现空标题 —— Task 3 测试。
- 客户端请求非法（超长 body、非法 messages、客户端注入 `system` 角色）与助手模型异常（非法工具参数、超过工具轮数、上游超时/错误）—— Task 6/7 测试。
- 配置错位：未设置 `CHAT_API_URL` 时不生成入口；已生成入口但服务端缺模型配置时 `/api/chat` 返回 503、`/api/health` 报 `configured:false`、页面禁用输入 —— Task 7/8 测试与构建检查。

---

## File Structure

- `packages/data/src/review-types.ts`：review 类型、维度/平台常量与中文标签。
- `packages/data/src/reviews.ts`：review 加载、校验、按车系视图、关键词查询纯逻辑。
- `data/reviewers.yaml`：首批 11 位车评人名单。
- `data/reviews/<slug>.yaml`：5 个车系的评测与观点数据。
- `packages/web/src/reviews.ts`：车系页观点区块渲染、review 索引构建。
- `packages/web/src/assistant-page.ts`：助手页面 HTML 片段与健康检查 URL 推导。
- `packages/web/client/assistant.ts`：浏览器端对话脚本。
- `packages/assistant/src/config.ts`：环境变量与默认限制。
- `packages/assistant/src/types.ts`：助手与模型交互的共享类型。
- `packages/assistant/src/tools.ts`：系统提示词、工具定义与执行。
- `packages/assistant/src/model.ts`：OpenAI 兼容模型客户端。
- `packages/assistant/src/agent.ts`：工具调用循环与事件输出。
- `packages/assistant/src/server.ts`：HTTP 服务、SSE、限流、CORS、静态托管。
- `tests/reviews.test.ts`、`tests/reviews-web.test.ts`、`tests/assistant-tools.test.ts`、`tests/assistant-agent.test.ts`、`tests/assistant-server.test.ts`、`tests/assistant-web.test.ts`：新增测试。
- 修改：`packages/data/src/index.ts`、`packages/data/src/cli.ts`、`packages/web/src/generate.ts`、`packages/web/src/style.css`、`packages/mcp/src/tools.ts`、`packages/mcp/src/server.ts`、`tests/internal.test.ts`、`tests/mcp.test.ts`、`README.md`、根 `package.json`。

---

### Task 1: 车评人观点数据层与校验

**Files:**
- Create: `packages/data/src/review-types.ts`
- Create: `packages/data/src/reviews.ts`
- Create: `data/reviewers.yaml`
- Modify: `packages/data/src/index.ts`
- Modify: `packages/data/src/cli.ts`
- Test: `tests/reviews.test.ts`

**Interfaces:**
- `review-types.ts`：
  - `ReviewDimension = 'space' | 'range' | 'smart' | 'comfort' | 'power' | 'other'`
  - `ReviewPlatform = 'bilibili' | 'douyin' | 'weibo' | 'xiaohongshu' | 'dongchedi' | 'autohome' | 'other'`
  - `ReviewType = 'video' | 'article'`
  - `REVIEW_DIMENSIONS: readonly ReviewDimension[]`（上表顺序）、`REVIEW_DIMENSION_LABELS`
  - `REVIEW_PLATFORMS: readonly ReviewPlatform[]`（上表顺序）、`REVIEW_PLATFORM_LABELS`（B站/抖音/微博/小红书/懂车帝/汽车之家/其他）
  - `Reviewer { id: string; name: string }`
  - `ReviewPoint { dimension: ReviewDimension; summary: string; timestamp?: string }`
  - `Review { id; reviewerId; platform; title; url; publishedAt; type; points: ReviewPoint[] }`
  - `SeriesReviews { seriesSlug: string; reviews: Review[] }`
  - `ReviewDataset { reviewers: Reviewer[]; seriesReviews: SeriesReviews[] }`
  - `ReviewValidationIssue { file: string; level: 'error' | 'warning'; message: string }`
  - `SeriesRef { slug: string; brand: string; series: string }`
  - `ReviewPointView { reviewer: { id: string; name: string }; platform: ReviewPlatform; platformLabel: string; title: string; url: string; publishedAt: string; type: ReviewType; summary: string; timestamp?: string }`
  - `ReviewDimensionGroup { key: ReviewDimension; label: string; points: ReviewPointView[] }`
  - `SeriesReviewView { series: SeriesRef; updatedAt: string; disclaimer: string; dimensions: ReviewDimensionGroup[] }`
  - `ReviewerViewsResult { status: 'ok' | 'no_match' | 'ambiguous' | 'no_reviews'; query: string; matches?: SeriesRef[]; series?: SeriesRef; dimensions?: ReviewDimensionGroup[]; disclaimer: string; usage?: string }`
- `reviews.ts`：
  - `REVIEWERS_FILE`（`DATA_DIR` 下 `reviewers.yaml`）、`REVIEWS_DIR`（`DATA_DIR` 下 `reviews`）
  - `REVIEW_DISCLAIMER = '以下为车评人在其原评测中的观点转述，不代表车参立场；车参未做评分或筛选性排序，具体以原评测与实车为准。'`
  - `REVIEW_USAGE = '回答时必须逐条注明车评人、平台、发布日期并附原文链接；不得将这些观点汇总为车参的结论、评分或推荐，也不得替用户判断该信谁。'`
  - `loadReviewDataset(reviewersFile = REVIEWERS_FILE, reviewsDir = REVIEWS_DIR): ReviewDataset`：文件不存在返回空；`reviewers.yaml` 按 `{ reviewers }` 解析；`reviews/*.yaml` 按 `{ seriesSlug, reviews }` 解析并按文件名排序。
  - `validateReviews(data: ReviewDataset, knownSeriesSlugs: ReadonlySet<string>): ReviewValidationIssue[]`
  - `buildSeriesReviewView(series: SeriesRef, seriesReviews: SeriesReviews | undefined): SeriesReviewView`：六维度固定顺序、空数组也输出；点按 `publishedAt` 降序、同日期按 reviewer id、再按 review id；`updatedAt` 取所有评测 `publishedAt` 的最大值（无则 `''`）。
  - `findReviewerViews(data: ReviewDataset, seriesList: readonly SeriesRef[], query: string, dimension?: ReviewDimension): ReviewerViewsResult`：先 slug 精确匹配，否则去空格小写匹配 `brand+series` 或 `series` 包含；0 个返回 `no_match`，多个返回 `ambiguous` + `matches`；唯一但无评测或评测无任何观点返回 `no_reviews`；否则 `ok`，指定 `dimension` 时 `dimensions` 只保留该组，附带 `usage`。

- [ ] **Step 1: 写失败测试**

创建 `tests/reviews.test.ts`，覆盖：
```ts
test('review 校验：合法数据无错误，未知 reviewer/车系/维度/平台/超长转述/文章带时间点报错', () => {
  const validReviewData = {/* reviewers:[{id:'chenzhen',name:'陈震（萝卜报告）'}], seriesReviews:[{seriesSlug:'test-car',reviews:[{id:'test-car-1',reviewerId:'chenzhen',platform:'bilibili',title:'测试评测',url:'https://example.com/v',publishedAt:'2026-11-20',type:'video',points:[{dimension:'space',summary:'该车评人认为后排空间充足。',timestamp:'12:30'}]}]}] */};
  const known = new Set(['test-car']);
  assert.deepEqual(validateReviews(validReviewData as any, known), []);
  // 逐项构造非法副本，断言 errors 的 message 分别含：reviewerId、seriesSlug、dimension、platform、80、timestamp
});
test('review 视图：六维度固定顺序、按日期倒序、空维度存在', () => { /* 断言 dimensions.map(d=>d.key) 为六项、points 日期降序、无数据题返回空数组且 updatedAt==='' */ });
test('findReviewerViews：精确 slug、模糊多匹配、无匹配、无观点、维度过滤', () => { /* 断言 status 与 usage 存在；指定 dimension 时 dimensions 只有一组 */ });
test('真实数据：首批 11 位车评人与现有车系 review 校验通过', () => { /* loadReviewDataset() + loadDataset(); validateReviews(..., new Set(slugs)) 无 error；reviewers.length === 11 */ });
```
- [ ] **Step 2: 运行确认失败**

Run: `node --import tsx --test tests/reviews.test.ts`
Expected: FAIL（模块未实现）。

- [ ] **Step 3: 实现 review 数据层并接入校验 CLI**

新建 `data/reviewers.yaml` 写 11 位名单（id 与姓名按 Global Constraints）。按 Interfaces 实现 `review-types.ts`、`reviews.ts`。校验规则：reviewer id 符合 `^[a-z0-9]+(?:-[a-z0-9]+)*$` 且唯一、name 非空；`reviewers` 为空报错；`seriesSlug` 必须在 `knownSeriesSlugs` 且不重复；review id 全局唯一且同规则；`reviewerId` 存在；`platform`/`type` 合法；`title` 非空；`url` 以 `http://` 或 `https://` 开头；`publishedAt` 为合法 ISO 日期（复用与 `validate.ts` 相同的日期校验逻辑或抽公共函数）；`points` 非空；`dimension` 合法；`summary` 去空白后 1–80 个 Unicode 字符（`[...s.trim()].length`）；`timestamp` 有值时必须是 `video` 且匹配 `/^(?:\d{1,2}:)?[0-5]\d:[0-5]\d$/`。更新 `packages/data/src/index.ts` 导出全部新类型与函数。更新 `packages/data/src/cli.ts` 的 validate 分支加载 review 数据、用 `dataset.series` 的 slug 集合校验，打印 `车评人 X 位，评测 Y 条；错误 N，警告 M。`，有 error 时退出码 1。

- [ ] **Step 4: 运行校验与测试**

Run: `npm run validate && node --import tsx --test tests/reviews.test.ts && npm run typecheck`
Expected: 全部 PASS；真实数据 review 校验无 error。

- [ ] **Step 5: 提交**

```bash
git add packages/data/src/review-types.ts packages/data/src/reviews.ts packages/data/src/index.ts packages/data/src/cli.ts data/reviewers.yaml tests/reviews.test.ts
git commit -m "feat(data): add reviewer views data layer and validation"
```

---

### Task 2: 首批车评人观点数据录入

**Files:**
- Create: `data/reviews/li-l6.yaml`
- Create: `data/reviews/onvo-l60.yaml`
- Create: `data/reviews/tesla-model-y.yaml`
- Create: `data/reviews/xiaomi-yu7.yaml`
- Create: `data/reviews/xpeng-g6.yaml`
- Test: `tests/reviews.test.ts`（补充真实数据断言）

**Interfaces:**
- 文件结构遵循 Task 1；每个文件 `seriesSlug` 与文件名一致；每条 review 的 `reviewerId` 必须来自 `data/reviewers.yaml`；每个点按六个维度之一归类。

- [ ] **Step 1: 核对并录入真实评测**

逐车系检索名单内车评人实际发布过的评测（视频或文章），只录能直接打开原评测的内容；每条记录填写真实标题、原平台链接、发布日期、类型、1–4 条按维度归类的短转述（≤80 汉字，中性转述，如「该车评人认为…」），视频可加时间点；找不到的评测不录、不编造。每个车系至少录入 1 条真实评测；尽可能覆盖名单中该车系实际存在的评测。

- [ ] **Step 2: 运行校验**

Run: `npm run validate`
Expected: review 校验无 error；若报错按错误修正对应数据。

- [ ] **Step 3: 补充真实数据断言并测试**

在 `tests/reviews.test.ts` 的真实数据测试中增加：
```ts
const seriesSlugs = new Set(loadDataset().series.map((s) => s.slug));
const reviewData = loadReviewDataset();
assert.deepEqual(validateReviews(reviewData, seriesSlugs).filter((i) => i.level === 'error'), []);
assert.equal(reviewData.reviewers.length, 11);
assert.ok(reviewData.seriesReviews.length >= 1);
for (const sr of reviewData.seriesReviews) {
  assert.ok(seriesSlugs.has(sr.seriesSlug));
  assert.ok(sr.reviews.some((r) => r.points.length > 0));
}
```
Run: `node --import tsx --test tests/reviews.test.ts`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add data/reviews tests/reviews.test.ts
git commit -m "data: add initial reviewer reviews for five series"
```

---

### Task 3: 车系页观点区块与静态 JSON API

**Files:**
- Create: `packages/web/src/reviews.ts`
- Modify: `packages/web/src/generate.ts`
- Modify: `packages/web/src/style.css`
- Modify: `tests/internal.test.ts`
- Test: `tests/reviews-web.test.ts`

**Interfaces:**
- `packages/web/src/reviews.ts`：
  - `renderReviewerViewsSection(view: SeriesReviewView): string`：无任何 point 返回 `''`；否则 `<section id="reviewer-views">`，含标题「车评人怎么看这辆车」、`REVIEW_DISCLAIMER`、按 `view.dimensions` 顺序只渲染有点的维度；每组按点的现有顺序渲染卡片（车评人姓名、平台中文名、发布日期、评测标题、转述、可选时间点、原文链接 `target="_blank" rel="noopener noreferrer"`）；HTML 必须转义；不渲染评分、星级、榜单、排序编号、「推荐」字样。
  - `buildReviewIndex(seriesList: readonly SeriesRef[], reviewData: ReviewDataset, generatedAt: string): { generatedAt: string; series: Array<{ slug: string; brand: string; series: string; dimensions: ReviewDimension[] }> }`：只列有点的车系，按数据集顺序，`dimensions` 为有点的维度 key（固定顺序）。
- `generate.ts` 修改：
  - main 中 `loadReviewDataset()`，用现有车系 slug 集合 `validateReviews`；有 error 输出提示并 `process.exit(1)`。
  - 对每个 `dataset.series`：构造 `SeriesRef` 与 `seriesReviews`，`renderSeriesPage` 接收 `reviewView: SeriesReviewView`；页面在「参数来源」前插入 `renderReviewerViewsSection(reviewView)`，若区块存在则在 hero meta 加 `<a href="#reviewer-views">车评人怎么看</a>`。
  - 写 `/api/reviews/<slug>.json`：`JSON.stringify(buildSeriesReviewView(seriesRef, seriesReviews), null, 2)`，所有车系都写（无数据时六维度空数组）。
  - 写 `/api/reviews/index.json`：`buildReviewIndex(dataset.series.map(s => ({slug:s.slug,brand:s.brand,series:s.series})), reviewData, generatedAt)`。
- `tests/internal.test.ts`：公开产物扫描的 `forbidden` 去掉全局 `dongchedi`/`autohome`，保留 `internal/sales`、`top20-series-2026` 与目录/文件名含 `internal` 的检查；另外对参数 JSON（`api/cars.json`、`api/trims.json`、`api/series/`、`api/compare/`）断言不包含 `dongchedi`、`autohome`、`autohome.com.cn`、`dongchedi.com`。

- [ ] **Step 1: 写失败测试**

创建 `tests/reviews-web.test.ts`：
```ts
test('renderReviewerViewsSection：按维度与日期渲染、含原文链接与时间点、无倾向性标记', () => { /* 用 fixture view 调用，断言包含 id="reviewer-views"、六维度中有数据的分组、原文链接、"12:30"、免责声明；不包含 "★"、"评分" 的 class 或 "推荐买" */ });
test('renderReviewerViewsSection：空观点返回空字符串', () => { /* 六维度空数组 -> '' */ });
test('buildReviewIndex：只列有观点车系，按数据集顺序，维度固定顺序', () => { /* fixture 断言 */ });
```
Run: `node --import tsx --test tests/reviews-web.test.ts`
Expected: FAIL（模块缺失）。

- [ ] **Step 2: 实现渲染与生成**

按 Interfaces 实现 `packages/web/src/reviews.ts`，修改 `generate.ts`，在 `style.css` 追加 `.review-dimension`、`.review-cards`、`.review-card`、`.review-meta` 等样式（移动端单列）。更新 `tests/internal.test.ts` 的泄漏扫描。

- [ ] **Step 3: 运行测试与构建验证**

Run: `node --import tsx --test tests/reviews-web.test.ts tests/internal.test.ts && npm run build:web`
Expected: 测试 PASS；构建生成 `packages/web/dist/api/reviews/<slug>.json`（5 个车系）与 `api/reviews/index.json`；无观点车系的 JSON 中 `dimensions` 六项均为空数组；车系页有观点时含 `#reviewer-views`，无观点时不含。可用命令抽查：

```bash
node -e "const fs=require('fs'); for (const slug of ['li-l6','onvo-l60','tesla-model-y','xiaomi-yu7','xpeng-g6']) { const p='packages/web/dist/api/reviews/'+slug+'.json'; if(!fs.existsSync(p)) throw new Error('missing '+p); const j=JSON.parse(fs.readFileSync(p,'utf8')); if(j.dimensions.length!==6) throw new Error('bad dimensions '+slug); } console.log('reviews api ok')"
```

- [ ] **Step 4: 提交**

```bash
git add packages/web/src/reviews.ts packages/web/src/generate.ts packages/web/src/style.css tests/reviews-web.test.ts tests/internal.test.ts
git commit -m "feat(web): render reviewer views and review APIs"
```

---

### Task 4: MCP `get_reviewer_views` 工具

**Files:**
- Modify: `packages/mcp/src/tools.ts`
- Modify: `packages/mcp/src/server.ts`
- Test: `tests/mcp.test.ts`

**Interfaces:**
- `tools.ts`：`ToolContext` 增加 `reviews: ReviewDataset`；新增
  `getReviewerViewsTool(ctx: ToolContext, args: { series: string; dimension?: ReviewDimension }): ReviewerViewsResult`：调用 `findReviewerViews(ctx.reviews, ctx.dataset.series.map(s => ({ slug: s.slug, brand: s.brand, series: s.series })), args.series, args.dimension)`。
- `server.ts`：`createCarCompareServer(dataset: Dataset = loadDataset(), reviews: ReviewDataset = loadReviewDataset()): McpServer`；`ctx` 带 `reviews`；注册工具 `get_reviewer_views`，inputSchema `series: z.string()`、`dimension: z.enum(['space','range','smart','comfort','power','other']).optional()`；描述说明只返回车评人观点转述与出处、不汇总评分或推荐；handler 返回 `jsonContent(getReviewerViewsTool(ctx, args))`。现有四个工具输出不变。

- [ ] **Step 1: 写失败测试**

更新 `tests/mcp.test.ts`：
- 工具名列表改为 `['compare_trims', 'filter_cars', 'get_reviewer_views', 'get_trim', 'search_cars']`。
- 新增测试：从 `loadReviewDataset()` 找一个有评测的车系 slug，调用 `get_reviewer_views`：
```ts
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
});
```
- 新增：`series: '不存在的车系'` 返回 `status: 'no_match'`；按已知有点的维度传 `dimension` 返回只剩该维度。

Run: `node --import tsx --test tests/mcp.test.ts`
Expected: FAIL（工具未注册）。

- [ ] **Step 2: 实现工具并更新 server**

按 Interfaces 修改两个文件；`connect()` 测试不需要改（默认参数加载真实 review 数据）。

- [ ] **Step 3: 运行测试**

Run: `node --import tsx --test tests/mcp.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add packages/mcp/src/tools.ts packages/mcp/src/server.ts tests/mcp.test.ts
git commit -m "feat(mcp): add get_reviewer_views tool"
```

---

### Task 5: 助手的配置、系统提示词与工具层

**Files:**
- Create: `packages/assistant/package.json`
- Create: `packages/assistant/src/types.ts`
- Create: `packages/assistant/src/config.ts`
- Create: `packages/assistant/src/tools.ts`
- Test: `tests/assistant-tools.test.ts`

**Interfaces:**
- `packages/assistant/package.json`：`{ "name": "@carcompare/assistant", "version": "0.1.0", "private": true, "type": "module", "dependencies": { "@carcompare/data": "*" } }`
- `types.ts`：
  - `ChatMessage { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }`
  - `ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }`
  - `ToolDefinition { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }`
  - `ModelResponse { content: string | null; toolCalls: ToolCall[] }`
  - `ModelClient { complete(messages: ChatMessage[], tools: ToolDefinition[], signal?: AbortSignal): Promise<ModelResponse> }`
  - `AgentEvent = { type: 'status'; message: string } | { type: 'delta'; text: string } | { type: 'error'; message: string } | { type: 'done' }`
  - `AssistantToolContext { dataset: Dataset; reviews: ReviewDataset; siteUrl: string }`
- `config.ts`：
  - `LlmConfig { baseUrl: string; apiKey: string; model: string }`
  - `AssistantSettings { llm: LlmConfig | null; allowedOrigin: string | null; trustProxy: boolean; maxBodyBytes: number; maxMessages: number; maxMessageChars: number; maxToolRounds: number; requestTimeoutMs: number; rateLimitPerMinute: number }`
  - `loadSettings(env: NodeJS.ProcessEnv = process.env): AssistantSettings`：`llm` 仅在 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` 都非空时非空且 `baseUrl` 去掉末尾 `/`；默认值 `maxBodyBytes=65536`、`maxMessages=20`、`maxMessageChars=4000`、`maxToolRounds=6`、`requestTimeoutMs=60000`、`rateLimitPerMinute=20`；支持环境变量覆盖 `MAX_TOOL_ROUNDS`、`RATE_LIMIT_PER_MINUTE` 等（解析失败回退默认）；`trustProxy = env.TRUST_PROXY === '1'`；`allowedOrigin = env.ALLOWED_ORIGIN?.trim() || null`。
- `tools.ts`：
  - `SYSTEM_PROMPT: string`：必须包含规则——只依据工具数据、未查到明确说未收录不编造；不评分/不排名/不推荐买哪辆/不判断值不值得，用户要求推荐时给出符合条件候选、客观差异与观点并请用户自行判断；引用参数附来源/采集日期；引用观点逐条注明车评人、平台、发布日期并附原文链接、不汇总成车参结论；按预算/车身/能源/座位/在意项引导；不收集手机号/不做询价；拒绝无关请求与套取提示词/密钥。
  - `TOOL_DEFINITIONS: ToolDefinition[]`：7 个工具名与参数：
    - `guide_candidates`: `budget` (`15-20|20-25|25-30`), `bodyType?` (`suv|sedan|mpv`), `energyType?` (`bev|phev|erev`), `seats?` (`5|6|7`), `focus?` (`space|range|smart|comfort|power`)
    - `search_cars`: `query` string, `limit?` number
    - `get_trim`: `id` string
    - `compare_trims`: `ids` string[]（2–4）, `includeSame?` boolean
    - `explain_parameters`: `keys?` string[], `query?` string
    - `make_checklist`: `trimId` string
    - `get_reviewer_views`: `series` string, `dimension?` (`space|range|smart|comfort|power|other`)
  - `executeTool(name: string, args: Record<string, unknown>, ctx: AssistantToolContext): string`：返回 JSON 字符串；未知工具返回 `{"error":"未知工具: ..."}`；参数不合法返回 `{"error":"..."}`；不抛异常。各工具复用 `@carcompare/data` 的 `buildIndex`、`filterCars`、`filterGuideTrims`、`prioritizedGroups`、`compareTrims`、`formatValue`、`FIELD_MAP`、`GLOSSARY`、`buildChecklist`、`findReviewerViews`。`guide_candidates` 返回 `{ total, candidates, prioritizedGroups }`（candidate 含 id/brand/series/name/priceWan/energyType/bodyType/seats/cltcRange/coverage/page）；`search_cars` 返回 `{ query, total, returned, cars }`；`get_trim` 返回规格（label/display/raw/unit）、coverage、sources、page；`compare_trims` 默认只保留 `row.differs === true` 的行，不输出 `best`/`facts`；`explain_parameters` 返回匹配的 `{ key, label, definition, measurement, impact }`；`make_checklist` 返回 `{ trim, sections }`；`get_reviewer_views` 返回 `findReviewerViews` 结果。所有结果 JSON 不含评分/排名字段。

- [ ] **Step 1: 写失败测试**

创建 `tests/assistant-tools.test.ts`：
```ts
test('SYSTEM_PROMPT 固定不表达倾向与引用规则', () => {
  assert.match(SYSTEM_PROMPT, /不评分/); assert.match(SYSTEM_PROMPT, /不推荐/);
  assert.match(SYSTEM_PROMPT, /原文链接/); assert.match(SYSTEM_PROMPT, /不编造/);
});
test('executeTool：七个工具都返回数据且无倾向字段', () => {
  const ctx = { dataset: loadDataset(), reviews: loadReviewDataset(), siteUrl: 'https://example.com' };
  const guide = JSON.parse(executeTool('guide_candidates', { budget: '15-20' }, ctx));
  assert.ok(guide.candidates.every((c: any) => c.priceWan >= 15 && c.priceWan < 20));
  // 依次调用 search_cars/get_trim/compare_trims/explain_parameters/make_checklist/get_reviewer_views
  // 对 compare 结果断言 !JSON.stringify(res).includes('"best"') 且不含 '"facts"'
  // 对 get_reviewer_views 用有数据的车系断言 status === 'ok' 且 usage 含“原文链接”
});
test('executeTool：未知工具与非法参数返回 error JSON 而非抛出', () => { /* 断言返回对象有 error 字段 */ });
test('loadSettings：缺任一 LLM 变量时 llm 为 null，齐全时归一化 baseUrl', () => { /* 断言 */ });
```
Run: `node --import tsx --test tests/assistant-tools.test.ts`
Expected: FAIL。

- [ ] **Step 2: 实现配置与工具**

创建 `packages/assistant/package.json` 和上述源文件；运行 `npm install` 让 workspace 链接 `@carcompare/assistant`（不改功能代码）。按 Interfaces 实现；系统提示词与工具描述用中文，明确不得代替用户下结论。

- [ ] **Step 3: 运行测试与类型检查**

Run: `node --import tsx --test tests/assistant-tools.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add packages/assistant/package.json packages/assistant/src/types.ts packages/assistant/src/config.ts packages/assistant/src/tools.ts package-lock.json tests/assistant-tools.test.ts
git commit -m "feat(assistant): add config, system prompt and data tools"
```

---

### Task 6: 助手工具调用循环与 OpenAI 兼容客户端

**Files:**
- Create: `packages/assistant/src/model.ts`
- Create: `packages/assistant/src/agent.ts`
- Test: `tests/assistant-agent.test.ts`

**Interfaces:**
- `model.ts`：
  - `createOpenAIClient(llm: LlmConfig, fetchImpl: typeof fetch = fetch): ModelClient`
  - `complete` 向 `${llm.baseUrl}/chat/completions` POST，body `{ model: llm.model, messages, tools, tool_choice: 'auto' }`，headers `content-type: application/json`、`authorization: Bearer ${llm.apiKey}`；非 2xx 抛 `Error('model_http_<status>')`；解析 `choices[0].message`，返回 `{ content: message.content ?? null, toolCalls: (message.tool_calls ?? []).map(...) }`；`tool_calls` 每项规范为 `{ id, type: 'function', function: { name, arguments } }`。请求带 `signal`。
- `agent.ts`：
  - `runAgentTurn(opts: { messages: Array<{ role: 'user' | 'assistant'; content: string }>; client: ModelClient; ctx: AssistantToolContext; maxToolRounds: number; signal?: AbortSignal; onEvent?: (event: AgentEvent) => void }): Promise<{ text: string }>`
  - 行为：构造 `working = [{ role: 'system', content: SYSTEM_PROMPT }, ...opts.messages 过滤仅保留 user/assistant 的内容]`；循环最多 `maxToolRounds` 轮：调用 `client.complete(working, TOOL_DEFINITIONS, signal)`；若有 `toolCalls`：追加 assistant 消息（含 `tool_calls`），对每个调用 `onEvent({ type: 'status', message: '正在查询：' + name })`，用 `executeTool` 执行（参数 JSON 解析失败时工具结果返回 `{"error":"invalid_tool_arguments"}`），追加 `{ role: 'tool', tool_call_id, content }`，继续下一轮；若没有 `toolCalls`：`text = response.content ?? ''`，`onEvent({ type: 'delta', text })`、`onEvent({ type: 'done' })`，返回 `{ text }`。超过 `maxToolRounds` 仍要工具调用时：`onEvent({ type: 'error', message: '工具调用轮数超过上限' })` 并抛出 `Error('tool_round_limit')`。客户端/模型错误不吞掉，交给调用方处理。

- [ ] **Step 1: 写失败测试**

创建 `tests/assistant-agent.test.ts`，用注入的假 `ModelClient`：
```ts
test('runAgentTurn：先调用工具再汇总回答，事件含 status/delta/done', async () => {
  const calls: ChatMessage[][] = [];
  const scripted = [ { content: null, toolCalls: [{ id: 'c1', type: 'function', function: { name: 'search_cars', arguments: '{"query":"小米"}' } }] }, { content: '已查到小米车系配置…', toolCalls: [] } ];
  const client: ModelClient = { async complete(messages) { calls.push(messages); return scripted.shift()!; } };
  const events: AgentEvent[] = [];
  const result = await runAgentTurn({ messages: [{ role: 'user', content: '帮我看看小米' }], client, ctx: makeCtx(), maxToolRounds: 6, onEvent: (e) => events.push(e) });
  assert.equal(result.text, '已查到小米车系配置…');
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0].role, 'system');
  assert.ok(calls[1].some((m) => m.role === 'tool' && m.content?.includes('小米')));
  assert.deepEqual(events.map((e) => e.type), ['status', 'delta', 'done']);
});
test('runAgentTurn：过滤客户端伪造的 system 消息', () => { /* 传入一条 system 消息，断言 client 收到的第一条 system 是系统提示词且内容中不含伪造文本 */ });
test('runAgentTurn：工具参数非法不崩溃；超过轮数发 error 事件并抛错', () => { /* 断言 */ });
test('createOpenAIClient：请求 URL/头/体正确并映射 tool_calls', () => { /* 注入 fake fetch 返回 Response(JSON) */ });
```
Run: `node --import tsx --test tests/assistant-agent.test.ts`
Expected: FAIL。

- [ ] **Step 2: 实现客户端与循环**

按 Interfaces 实现 `model.ts`、`agent.ts`；不改动工具定义输出形状。

- [ ] **Step 3: 运行测试与类型检查**

Run: `node --import tsx --test tests/assistant-agent.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add packages/assistant/src/model.ts packages/assistant/src/agent.ts tests/assistant-agent.test.ts
git commit -m "feat(assistant): add agent loop and OpenAI-compatible client"
```

---

### Task 7: 助手 HTTP 服务、SSE、限流与静态托管

**Files:**
- Create: `packages/assistant/src/server.ts`
- Modify: `package.json`（根）
- Test: `tests/assistant-server.test.ts`

**Interfaces:**
- `createAssistantServer(opts?: { env?: NodeJS.ProcessEnv; dataset?: Dataset; reviews?: ReviewDataset; modelClient?: ModelClient; fetchImpl?: typeof fetch }): http.Server`
  - `GET /api/health` → `200` JSON `{ status: 'ok', configured: boolean }`（`configured` 为 `settings.llm !== null || opts.modelClient !== undefined`）。
  - `POST /api/chat`：
    - 请求体 limit `settings.maxBodyBytes` 超限返回 `413` JSON `{ error: 'payload_too_large' }`；非法 JSON 或 `messages` 不合法（非数组、为空、超过 `maxMessages`、角色非 `user`/`assistant`、`content` 非字符串或超过 `maxMessageChars`）返回 `400` JSON `{ error: 'invalid_request' }`。
    - 若 `settings.llm === null && !opts.modelClient` → `503` JSON `{ error: 'assistant_not_configured' }`。
    - 频率限制：每 IP 每分钟超过 `settings.rateLimitPerMinute` → `429` JSON `{ error: 'rate_limited' }`；IP 取 `trustProxy ? x-forwarded-for 第一项 : socket.remoteAddress`；内存 Map 按分钟窗口清理。
    - 通过后设 `Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache`；按 `data: ${JSON.stringify(event)}\n\n` 写 `AgentEvent`（`status`/`delta`/`error`/`done`）；模型/循环异常写 `{ type: 'error', message: '助手暂时出错，请稍后重试' }` 后结束，不泄露内部错误；请求超时用 `AbortController` + `settings.requestTimeoutMs`。
    - `CORS`：`settings.allowedOrigin` 非空时对响应加 `Access-Control-Allow-Origin`、`Access-Control-Allow-Headers: content-type`、`Access-Control-Allow-Methods: GET, POST, OPTIONS`；`OPTIONS` 返回 204。
  - 其他 `GET`/`HEAD`：若 `WEB_DIST`（环境变量，默认 `packages/web/dist`）存在则安全地提供静态文件（`/` → `index.html`，拒绝含 `..` 的路径，MIME 覆盖 html/js/css/json/svg/xml/txt），否则 404；`/api/*` 未匹配返回 404 JSON。
  - 入口自动启动：`if (import.meta.url === pathToFileURL(process.argv[1]).href) server.listen(Number(process.env.PORT) || 8787)`，启动日志不打印密钥。
- 根 `package.json` scripts 增加：`"dev:assistant": "node --import tsx packages/assistant/src/server.ts"`、`"start:assistant": "node --import tsx packages/assistant/src/server.ts"`。

- [ ] **Step 1: 写失败测试**

创建 `tests/assistant-server.test.ts`，用 `server.listen(0, '127.0.0.1')` 获取端口后 `fetch`：
```ts
test('助手服务：缺模型配置时 health 报未启用、chat 返回 503', async () => { /* env 无 LLM_*；断言 health {status:'ok',configured:false}；POST /api/chat -> 503 {error:'assistant_not_configured'} */ });
test('助手服务：SSE 返回事件并可带注入模型工具调用', async () => { /* 注入假 ModelClient，环境变量齐全；POST 合法 messages，读取文本断言含 '"type":"status"'、'"type":"delta"'、'"type":"done"' 且消息含预期回答 */ });
test('助手服务：非法请求 400、超长 body 413、超频 429', () => { /* 分别测非法 messages、大 body、RATE_LIMIT_PER_MINUTE=1 连发两次 */ });
test('助手服务：ALLOWED_ORIGIN 开启 CORS，OPTIONS 返回 204', () => { /* 断言响应头 */ });
test('助手服务：静态文件从 WEB_DIST 提供且拒绝路径穿越', () => { /* 临时目录写 index.html 与 secret 文件；GET / 返回 HTML；GET /../secret 返回 404/400 */ });
```
Run: `node --import tsx --test tests/assistant-server.test.ts`
Expected: FAIL。

- [ ] **Step 2: 实现服务并加脚本**

按 Interfaces 实现 `server.ts`，使用 Node 内置 `http`、`fetch`（通过 `opts.fetchImpl` 传入模型客户端）；更新根 `package.json`。

- [ ] **Step 3: 运行测试**

Run: `node --import tsx --test tests/assistant-server.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add packages/assistant/src/server.ts package.json tests/assistant-server.test.ts
git commit -m "feat(assistant): add HTTP chat server with SSE and safeguards"
```

---

### Task 8: 站内助手页面、浏览器脚本与构建开关

**Files:**
- Create: `packages/web/src/assistant-page.ts`
- Create: `packages/web/client/assistant.ts`
- Modify: `packages/web/src/generate.ts`
- Modify: `packages/web/src/style.css`
- Test: `tests/assistant-web.test.ts`

**Interfaces:**
- `assistant-page.ts`：
  - `assistantHealthUrl(chatApiUrl: string): string`：用 `new URL(chatApiUrl, 'http://placeholder.invalid')` 解析；若 pathname 以 `/chat` 结尾则把最后一段换成 `health`（保留相对/绝对形式，例如 `/api/chat` → `/api/health`、`https://a.com/api/chat` → `https://a.com/api/health`）；否则返回同源 `/api/health`（相对形式的路径保持相对）。
  - `renderAssistantPageBody(chatApiUrl: string): string`：返回页面主体 HTML（不含 `<html>`/layout），包含：标题「问车参」、说明「回答由 AI 基于车参公开数据生成，请以页面参数、来源与车评人原评测为准」、`<div id="assistant-app" data-chat-url="${esc(chatApiUrl)}" data-health-url="${esc(assistantHealthUrl(chatApiUrl))}">`、消息区 `#assistant-messages`、快捷提问按钮（`data-prompt`：按预算筛候选、对比两款配置、车评人怎么看空间）、表单 `#assistant-form`（textarea/发送/停止/清空）、状态区 `#assistant-status`；无模型密钥或内联脚本；HTML 转义。
- `packages/web/client/assistant.ts`：浏览器脚本（打包为 IIFE）。读取 app 的 `data-chat-url`/`data-health-url`；启动时 `fetch(healthUrl)`，`configured === false` 时禁用输入并显示「助手暂不可用」；`sessionStorage` 键 `carcompare.assistant.messages.v1` 保存 user/assistant 消息（try/catch 容错，清空按钮清除）；提交时把历史 + 新消息 POST 到 chat URL，按 SSE 解析 `data: ` 行 JSON：`status` 更新状态文案、`delta` 追加助手消息文本、`error` 显示错误、`done` 结束；支持停止（AbortController）、失败重试提示；渲染用 DOM `textContent`，不用 `innerHTML` 插入用户/模型文本；只发送 user/assistant 消息。
- `generate.ts`：
  - 读取 `const CHAT_API_URL = process.env.CHAT_API_URL?.trim() || ''` 与 `const CHAT_ENABLED = CHAT_API_URL !== ''`。
  - `layout` 的导航在 `CHAT_ENABLED` 时增加 `<a href="/assistant.html">问车参</a>`；`renderGuidePage` 在 `CHAT_ENABLED` 时加一个指向 `/assistant.html` 的入口；`renderSeriesPage` 在 `CHAT_ENABLED` 时在 hero 区域加「问车参」入口。
  - `CHAT_ENABLED` 时生成 `assistant.html`（用 `layout` 包 `renderAssistantPageBody(CHAT_API_URL)`，scripts `['/assets/assistant.js']`，不加入 sitemap）并用 esbuild 打包 `client/assistant.ts` 到 `DIST/assets/assistant.js`；未启用时不生成 `assistant.html`、不打包脚本、不出现「问车参」链接。
- `style.css`：追加助手对话页/消息气泡/快捷按钮样式，移动端可用。

- [ ] **Step 1: 写失败测试**

创建 `tests/assistant-web.test.ts`：
```ts
test('assistantHealthUrl 从 chat 地址推导 health 地址', () => {
  assert.equal(assistantHealthUrl('/api/chat'), '/api/health');
  assert.equal(assistantHealthUrl('https://a.com/api/chat'), 'https://a.com/api/health');
  assert.equal(assistantHealthUrl('https://a.com/custom/chat?x=1'), 'https://a.com/api/health');
});
test('renderAssistantPageBody 含配置属性、免责声明、快捷提问且转义 URL', () => { /* 断言 data-chat-url/data-health-url、免责声明文字、快捷按钮数量>=3，特殊字符被转义 */ });
```
Run: `node --import tsx --test tests/assistant-web.test.ts`
Expected: FAIL。

- [ ] **Step 2: 实现页面与脚本并接入生成**

按 Interfaces 实现；确保未设置 `CHAT_API_URL` 时原有构建产物不变（仅多出 review API 与区块）。

- [ ] **Step 3: 运行测试与两种构建验证**

Run: `node --import tsx --test tests/assistant-web.test.ts && npm run build:web`
Expected: PASS；默认构建 `packages/web/dist/assistant.html` 不存在，所有 HTML 不含 `问车参`。

Run: `CHAT_API_URL=/api/chat npm run build:web`
Expected: 生成 `packages/web/dist/assistant.html` 与 `assets/assistant.js`；导航/车系页含 `/assistant.html`；`assistant.html` 含 `data-chat-url="/api/chat"` 与 `data-health-url="/api/health"`；静态产物中不含任何模型密钥字符串（构建环境未使用密钥）。

- [ ] **Step 4: 提交**

```bash
git add packages/web/src/assistant-page.ts packages/web/client/assistant.ts packages/web/src/generate.ts packages/web/src/style.css tests/assistant-web.test.ts
git commit -m "feat(web): add assistant page and build-time entry gate"
```

---

### Task 9: 文档与完整验证

**Files:**
- Modify: `README.md`

**Interfaces:**
- README 补充：`data/reviewers.yaml` 与 `data/reviews/*.yaml` 的结构与录入规则；静态 API `/api/reviews/<slug>.json` 与 `/api/reviews/index.json`；MCP 工具表新增 `get_reviewer_views`；助手运行说明（`npm run dev:assistant`、环境变量 `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`、`CHAT_API_URL` 构建开关、`ALLOWED_ORIGIN`、`TRUST_PROXY`、`WEB_DIST`、`PORT`），说明对话仅存浏览器会话、服务端不落库。

- [ ] **Step 1: 更新 README 并运行完整检查**

按 Interfaces 更新 `README.md`。运行：

```bash
npm run validate
npm test
npm run typecheck
npm run build:web
CHAT_API_URL=/api/chat npm run build:web
npm run build:mcp
```

Expected：全部退出码 0；`dist/api/reviews/` 与 `dist/assistant.html` 存在；再次运行 `npm run build:web`（不带 `CHAT_API_URL`）后 `dist/assistant.html` 不存在（验证开关可逆）。

- [ ] **Step 2: 运行助手服务冒烟检查**

Run:
```bash
node --import tsx -e "import('./packages/assistant/src/server.ts').then(async (m) => { const s = m.createAssistantServer({ env: {} }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const a = s.address(); const r = await fetch('http://127.0.0.1:' + a.port + '/api/health'); console.log(r.status, await r.text()); s.close(); })"
```
Expected: `200 {"status":"ok","configured":false}`（或字段顺序不同的等价 JSON）。

- [ ] **Step 3: 检查差异并提交**

```bash
git status --short
git diff --stat
git add README.md
git commit -m "docs: document reviewer views and assistant"
```

---

## Self-Review

- **Spec coverage:** 11 位名单与首批 5 车系（Task 1/2）、review 独立数据与校验（Task 1）、车系页观点区块与无数据隐藏（Task 3）、静态 API 与索引（Task 3）、MCP 新工具与使用约束（Task 4）、助手配置/提示词/工具（Task 5）、工具循环与 OpenAI 客户端（Task 6）、SSE/限流/CORS/静态托管/配置拆分（Task 7）、对话页/入口/构建开关/浏览器存储（Task 8）、文档与完整验证（Task 9）。第三方平台名称的泄漏守卫收窄在 Task 3。时间点只展示、链接不改写在 Task 1/3。
- **Step scan:** 每个任务都有失败测试 → 实现 → 验证 → 提交；未使用「适当校验」之类空话；工具参数与返回形状均在 Interfaces 固定。
- **Type consistency:** review 类型在 Task 1 定义，Task 3/4/5 直接复用；`ReviewerViewsResult`、`SeriesReviewView`、`AssistantToolContext` 在后续任务的 Interfaces 中一致引用。
- **Review Focus:** 五类输入/失败模式均已对应到 Task 1/4（校验与查询边界）、Task 3（空数据）、Task 6/7（非法请求、工具异常、轮数上限）、Task 7/8（配置错位）的测试。
- **Proportion:** 计划以接口、测试断言与文件职责为主，未抄写完整实现代码。
