# 车参新手选车路径与数据扩容 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让新手从硬条件引导走到本地候选清单、2–4 车对比与到店确认清单，并按 2026 年 1–11 月销量 Top20 并集把数据扩到 58 个车系。

**Architecture:** 保持纯静态站：数据层（`packages/data`）负责分层校验、引导筛选、候选清单与清单生成等纯逻辑；静态生成器（`packages/web`）生成车系页、词典页、引导/清单/本地对比壳页、精选静态对比页与 JSON API；浏览器端用 localStorage 和 `/api/trims.json` 完成筛选、收藏、对比与打印。所有比较输出去掉倾向性标记。销量抓取与选品数据只放在 `internal/sales/`，不进入 `dist/`。

**Tech Stack:** TypeScript、Node 20、`node:test`、tsx、esbuild、yaml。

**Spec:** `docs/superpowers/specs/2026-12-31-newbie-path-design.md`

## Global Constraints

- 不表达倾向：无评分、无排名、无推荐、无“更优”标记、无“值不值得加钱”结论。
- 引导只按硬条件筛选；“在意项”只调整参数分组顺序，不影响入选。
- 公开参数与来源只允许 `official`（品牌官网）或 `miit`（工信部公告）；禁止汽车之家、懂车帝等媒体来源。
- 销量数据只用于内部选品，不进入任何公开页面、API、MCP 或公开来源标注。
- 纯静态、无后端、无账号、无手机号/线索/广告/UGC。
- 预算区间为左闭右开：`15-20` 为 `15 <= price < 20`，`20-25` 为 `20 <= price < 25`，`25-30` 为 `25 <= price <= 30`。
- 核心字段固定为 15 个：`price`、`level`、`bodyType`、`energyType`、`length`、`width`、`height`、`wheelbase`、`batteryCapacity`、`batteryType`、`cltcRange`、`motorPower`、`motorTorque`、`driveType`、`topSpeed`。
- `coverage: core` 要求 15 个核心字段完整；`coverage: full` 要求 `FIELDS` 全部字段完整。
- `seats`、`year`、`zeroTo100`、`heatPump` 为扩展字段：仅官网/工信部明确标注时填写；官网配置表没有“热泵”条目不得记为 `false`，系列级加速数据不得外推到具体配置；官方未标座位数时留空（不按车型常识推断），引导按座位筛选时该配置不匹配具体座位条件。
- 不得用推导值、第三方媒体值或推测值补位；官方/工信部确实未公布的值不得编造，该车系保持 `coverage: core` 并在报告/提交中说明。
- 每个数据修改后运行 `npm run validate`、`npm test`、`npm run typecheck`；网站改动后额外运行 `npm run build:web`。

## Review Focus

- 用户粘贴带非法/缺省查询参数的引导 URL：不崩溃，回退到表单初始态，不错误筛选。
- 候选清单超过 4 个或浏览器禁用/损坏 localStorage：清单最多保留 4 个 id，读写异常不阻断页面。
- 本地对比出现少于 2 个、多于 4 个或不存在的配置 id：显示明确提示，不渲染空白表格。
- 对比项缺失（core 车系没有扩展字段）：显示“—”，不把缺失当成“无”、不参与任何“优/劣”推断。
- 公开产物泄漏内部销量数据或媒体来源：`dist/` 中不出现 `dongchedi`、`autohome`、`internal/sales` 或销量数字。

---

## File Structure

- `packages/data/src/types.ts`：`Coverage`、`Series.coverage`、`LoadedTrim.coverage`。
- `packages/data/src/fields.ts`：字段定义；去掉 `direction`/`required`，增加 `core`、`CORE_FIELD_KEYS`、`requiredFields(coverage)`。
- `packages/data/src/validate.ts`：按 coverage 校验必填；拒绝无效 coverage。
- `packages/data/src/compare.ts`：去掉 `best`、`CompareResult.facts`、`buildFacts`。
- `packages/data/src/query.ts`：索引项带 `coverage`。
- `packages/data/src/glossary.ts`：字段解读词典。
- `packages/data/src/guide.ts`：引导条件解析、筛选、分组排序。
- `packages/data/src/shortlist.ts`：localStorage 候选清单纯逻辑。
- `packages/data/src/checklist.ts`：到店确认清单生成。
- `packages/mcp/src/tools.ts` / `server.ts`：MCP 去倾向化并带 coverage。
- `packages/web/src/popular.ts`：精选静态对比对校验。
- `packages/web/src/generate.ts`：页面、API、sitemap 生成。
- `packages/web/client/app.ts`（及 `guide.ts`、`shortlist-page.ts`、`local-compare.ts`）：浏览器交互。
- `data/popular-compares.json`：精选静态对比页列表。
- `internal/sales/`：内部销量原始数据、抓取/分析脚本与 58 车系清单。
- `tests/*.test.ts`：单元、MCP 与数据集成测试。

---

### Task 1: 数据模型与分层校验

**Files:**
- Modify: `packages/data/src/types.ts`
- Modify: `packages/data/src/fields.ts`
- Modify: `packages/data/src/loader.ts`
- Modify: `packages/data/src/validate.ts`
- Modify: `packages/data/src/index.ts`
- Modify: `packages/data/src/cli.ts`
- Modify: `data/series/*.yaml`（现有 5 个文件先设 `coverage: core`，保留原有官网真实值，不补造扩展值）
- Test: `tests/data.test.ts`

**Interfaces:**
- `export type Coverage = 'core' | 'full'`（`types.ts`）
- `Series.coverage: Coverage`；`LoadedTrim.coverage: Coverage`
- `FieldDef` 删除 `direction`、`required`，新增 `core?: boolean`
- `export const CORE_FIELD_KEYS: readonly string[]`（15 个，与 Global Constraints 一致）
- `export function requiredFields(coverage: Coverage = 'full'): FieldDef[]`：core 返回核心字段，full 返回全部 `FIELDS`
- `validateDataset(series: Series[]): ValidationIssue[]`：缺/非法 `coverage` 报 error；full 缺任意字段报 error；core 只缺扩展字段不报错
- `Loader`：加载时把车系 `coverage` 写入每个 `LoadedTrim.coverage`
- `coverage` CLI 输出附带 `[core]`/`[full]`

- [ ] **Step 1: 写失败测试**

在 `tests/data.test.ts` 增加：

```ts
test('分层校验：core 缺扩展字段通过，full 缺任意字段报错', () => {
  const base = { brand: '测试', series: '测试车', slug: 'test-car', sources: [{ id: 's1', type: 'official', title: '官网', url: 'https://example.com', retrievedAt: '2026-12-01' }], trims: [{ id: 'test-car-pro', name: 'Pro', sourceIds: ['s1'], specs: coreSpecs() }] };
  assert.deepEqual(validateDataset([{ ...base, coverage: 'core' } as any]).filter(i => i.level === 'error'), []);
  assert.ok(validateDataset([{ ...base, coverage: 'full' } as any]).some(i => i.level === 'error' && i.message.includes('缺少必填字段')));
  assert.ok(validateDataset([{ ...base } as any]).some(i => i.level === 'error' && i.message.includes('coverage')));
});
```

`coreSpecs()` 在测试内构造 15 个核心字段的合法值（参考现有 `fields.ts` 类型/枚举与范围），不含扩展字段。把原来“数据集恰好 5 车系 13 配置”和依赖整库精确条数的断言改为 `>=` 或基于固定测试夹具；保留真实数据集“无错误无警告、来源合法、必填齐全”断言。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --import tsx --test tests/data.test.ts`
Expected: FAIL（`coverage` 相关校验未实现、核心字段函数不存在）。

- [ ] **Step 3: 实现类型与校验**

在 `fields.ts` 给 15 个核心字段加 `core: true`，移除全部 `direction`/`required`；导出 `CORE_FIELD_KEYS` 与 `requiredFields(coverage)`。在 `validate.ts` 先校验 `s.coverage` 属于 `['core','full']`，再按 `requiredFields(s.coverage)` 检查缺失；类型/枚举/范围检查保持。`loader.ts` 透传 `coverage`。批量给现有 YAML 加 `coverage: core`（原有官网字段与来源保持不变，删除本任务新增的无官方依据的值与来源）。同步修正 `index.ts` 导出与 `compare.ts` 中因删除 `direction` 产生的编译错误（此步只删除“最优项”计算中对 `direction` 的依赖，完整去倾向化在 Task 2 完成）。

- [ ] **Step 4: 运行校验与测试**

Run: `npm run validate && npm test && npm run typecheck`
Expected: 全部通过；现有 5 个车系以 `coverage: core` 通过，且数值全部来自原有官网/工信部来源。

- [ ] **Step 5: 提交**

```bash
git add packages/data data/series tests/data.test.ts
git commit -m "feat(data): add core/full layered validation"
```

---

### Task 2: 对比、API 与 MCP 去倾向化

**Files:**
- Modify: `packages/data/src/compare.ts`
- Modify: `packages/data/src/query.ts`
- Modify: `packages/data/src/index.ts`
- Modify: `packages/mcp/src/tools.ts`
- Modify: `packages/mcp/src/server.ts`
- Modify: `packages/web/src/generate.ts`（去掉 `best`/`facts` 渲染与输出）
- Test: `tests/data.test.ts`、`tests/mcp.test.ts`

**Interfaces:**
- `CompareCell` 仅含 `{ value: SpecValue | null; display: string }`（无 `best`）
- `CompareResult` 仅含 `{ trims; sections }`（无 `facts`）；删除 `buildFacts` 导出
- `CarIndexItem` 增加 `coverage: Coverage`
- `compareTrimsTool` 输出无 `facts`；`values` 项为 `{ display, raw }`（无 `best`）
- `search_cars` / `filter_cars` / `get_trim` 输出增加 `coverage`
- MCP 工具描述删去“数值字段按统一方向标注更优一方”等倾向表述

- [ ] **Step 1: 写失败测试**

更新 `tests/data.test.ts`：对比测试断言 `priceRow.cells[0]` 只有 `value/display`、结果无 `facts` 键、`'best' in cell === false`。更新 `tests/mcp.test.ts`：`compare_trims` 结果不含 `best`/`facts`，`get_trim` 与 `search_cars` 返回合法 `coverage`；把依赖 5 车系精确条数的断言改成属性断言（如“小米结果 ≥1 且每项都有 id/price/page”）。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --import tsx --test tests/data.test.ts tests/mcp.test.ts`
Expected: FAIL（仍存在 `best`/`facts`）。

- [ ] **Step 3: 删除倾向输出**

修改 `compare.ts` 删除最优项计算、`buildFacts` 和 `facts` 字段；`query.ts` 的 `buildIndex` 补 `coverage`；`index.ts` 删 `buildFacts` 导出；`tools.ts` 输出与描述同步；`server.ts` 描述同步。更新 `generate.ts` 中引用 `best`/`facts` 的模板（对比页只列数值与差异，不标优、不生成结论段落）。

- [ ] **Step 4: 运行测试与类型检查**

Run: `npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages tests
git commit -m "refactor: remove evaluative comparison output from data, API and MCP"
```

---

### Task 3: 参数解读词典与词典页

**Files:**
- Create: `packages/data/src/glossary.ts`
- Modify: `packages/data/src/index.ts`
- Modify: `packages/web/src/generate.ts`
- Modify: `packages/web/src/style.css`
- Test: `tests/glossary.test.ts`

**Interfaces:**
- `export interface GlossaryEntry { key: string; label: string; definition: string; measurement: string; impact: string }`
- `export const GLOSSARY: Record<string, GlossaryEntry>`：覆盖 `FIELDS` 中每个 key
- 生成 `/dictionary.html`，每条锚点 `id="field-<key>"`；车系页、对比页参数名链接到 `/dictionary.html#field-<key>`；站点导航增加“参数解读”

- [ ] **Step 1: 写失败测试**

`tests/glossary.test.ts`：每个 `FIELDS` 的 key 都有词条且三个文本非空；所有词条不含 `/推荐|最好|最优|值得|更强|更划算|必买/`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --import tsx --test tests/glossary.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现词典与页面**

编写覆盖全部字段的词条，只写定义、单位/工况口径（如 CLTC 为台架工况、工信部申报口径）、影响什么使用体验，不评价优劣。`generate.ts` 新增 `renderDictionaryPage()`，按 `FIELDS` 的 `group` + `GROUP_LABELS` 分组展示；参数行 label 改为词典链接。补充词典页样式与移动端可读布局。

- [ ] **Step 4: 运行测试与构建**

Run: `npm test && npm run typecheck && npm run build:web`
Expected: PASS，`packages/web/dist/dictionary.html` 存在。

- [ ] **Step 5: 提交**

```bash
git add packages/data/src/glossary.ts packages/data/src/index.ts packages/web tests/glossary.test.ts
git commit -m "feat: add objective spec glossary and dictionary page"
```

---

### Task 4: 精选静态对比页、全量配置 API 与站点产物

**Files:**
- Create: `packages/web/src/popular.ts`
- Create: `data/popular-compares.json`
- Modify: `packages/web/src/generate.ts`
- Modify: `packages/data/src/query.ts`（若 Task 1 未加 coverage）
- Test: `tests/popular.test.ts`

**Interfaces:**
- `export function selectPopularPairs(existingIds: Set<string>, pairs: Array<[string, string]>): Array<[string, string]>`：校验每对两个不同且存在的 id，去重（含反向），非法抛错
- `data/popular-compares.json`：`{ "pairs": [["idA","idB"], ...] }`，手工精选 8 对（同价位/同车身优先；初始用现有配置，例如 `xiaomi-yu7-2025-rwd` 对 `tesla-model-y-2025-rwd`）
- 生成 `GET /api/trims.json`：`{ generatedAt, trims: LoadedTrim[] }`（含 specs、sources、coverage），供浏览器本地筛选/对比
- `GET /api/cars.json` 每项含 `coverage`；`api/series/*.json` 含 `coverage`
- 只为 `popular-compares.json` 中的对生成 `/compare/<a>-vs-<b>.html` 与 `/api/compare/<a>-vs-<b>.json`，sitemap 同步只列这些页
- 对比 API JSON 只含 `trims`、`sections`、`sources`、`generatedAt`、`pair`（无 `best`/`facts`）

- [ ] **Step 1: 写失败测试**

`tests/popular.test.ts`：合法对通过；未知 id、相同 id、重复/反向重复、非 2 元组抛错。另加断言读取 `data/popular-compares.json` 数量为 8。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --import tsx --test tests/popular.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现生成器改造**

编写 `popular.ts` 并接入 `generate.ts main()`；替换原来的双重循环与 sitemap 全量组合；新增 `/api/trims.json`；保证 `dist/` 不复制 `internal/`；布局导航补引导/候选清单入口占位（后续 Task 6 接页面）。

- [ ] **Step 4: 验证产物**

Run: `npm test && npm run typecheck && npm run build:web`
Expected: 构建输出对比页数量等于配置的精选对数；`grep -R "best\|facts" packages/web/dist/api/compare` 无匹配。

- [ ] **Step 5: 提交**

```bash
git add packages/web/src/popular.ts packages/web/src/generate.ts data/popular-compares.json tests/popular.test.ts
git commit -m "feat(web): build only curated static comparisons and expose full trim API"
```

---

### Task 5: 引导筛选、候选清单、到店清单纯逻辑

**Files:**
- Create: `packages/data/src/guide.ts`
- Create: `packages/data/src/shortlist.ts`
- Create: `packages/data/src/checklist.ts`
- Modify: `packages/data/src/index.ts`
- Test: `tests/guide.test.ts`、`tests/shortlist.test.ts`

**Interfaces:**
- `guide.ts`：
  - `export type BudgetRange = '15-20' | '20-25' | '25-30'`
  - `export type GuideBodyType = 'suv' | 'sedan' | 'mpv'`；`GuideEnergyType = 'bev' | 'phev' | 'erev'`；`FocusArea = 'space' | 'range' | 'smart' | 'comfort' | 'power'`
  - `export interface GuideFilters { budget: BudgetRange; bodyType?: GuideBodyType; energyType?: GuideEnergyType; seats?: 5 | 6 | 7; focus?: FocusArea }`
  - `parseGuideParams(params: URLSearchParams): GuideFilters | null`（缺/非法 budget 或任一可选参数非法均返回 null）
  - `toGuideParams(filters: GuideFilters): URLSearchParams`
  - `filterGuideTrims(items: CarIndexItem[], filters: GuideFilters): CarIndexItem[]`（保持原顺序，不排序）
  - `prioritizedGroups(focus?: FocusArea): FieldGroup[]`（无 focus 用基础顺序；space→body 提前，range→charging、powertrain 提前，smart→adas 提前，comfort→cabin 提前，power→powertrain 提前，其余保持原相对顺序）
- `shortlist.ts`：
  - `SHORTLIST_KEY = 'carcompare.candidates.v1'`；`SHORTLIST_MAX = 4`
  - `readShortlist(storage)`（去重、截断 4、异常返回 `[]`）、`addToShortlist(storage, id): { ids: string[]; result: 'added' | 'duplicate' | 'full' }`、`removeFromShortlist(storage, id)`、`clearShortlist(storage)`
  - storage 接口 `{ getItem(k: string): string | null; setItem(k: string, v: string): void }`
- `checklist.ts`：
  - `export interface ChecklistSection { key: 'space' | 'infotainment' | 'charging' | 'testdrive' | 'configs' | 'price'; title: string; items: string[] }`
  - `buildChecklist(trim: { id: string; brand: string; series: string; name: string; specs: Record<string, SpecValue> }): ChecklistSection[]`
  - 固定 6 组客观核实项：空间、车机与屏幕、真实补能、试驾质感、配置实车有无、价格与权益；使用 trim 已填数值生成可核对句子（如“确认后备厢能否放下……；参数表标注后备厢容积 X L”），不评价好坏

- [ ] **Step 1: 写失败测试**

`tests/guide.test.ts`：预算边界（19.99 在 15-20、20 在 20-25、25 在 25-30、30 在 25-30）、body/energy/seats 精确筛选、结果保持输入顺序、focus 不改变结果 id、只改变分组顺序、非法参数返回 null、URL 往返一致。

`tests/shortlist.test.ts`：添加/去重/第 5 个返回 `full`/移除/清空/损坏 JSON 返回 `[]`/setItem 抛错不抛出；`buildChecklist` 返回 6 组、含车型名、不同 specs 不报错、文案不含 `/推荐|最|更优|值得/`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --import tsx --test tests/guide.test.ts tests/shortlist.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现三个纯模块**

实现接口并通过 `packages/data/src/index.ts` 导出。注意 `filterGuideTrims` 用 `CarIndexItem` 的 `price/bodyType/energyType/seats`，缺失字段不匹配任何非空条件（只有 budget 必选）。

- [ ] **Step 4: 运行测试**

Run: `npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/data/src/guide.ts packages/data/src/shortlist.ts packages/data/src/checklist.ts packages/data/src/index.ts tests/guide.test.ts tests/shortlist.test.ts
git commit -m "feat(data): add guide filters, local shortlist and store checklist logic"
```

---

### Task 6: 引导页、候选清单页、本地对比页与到店清单界面

**Files:**
- Modify: `packages/web/src/generate.ts`
- Modify: `packages/web/client/app.ts`
- Create: `packages/web/client/guide-page.ts`
- Create: `packages/web/client/shortlist-page.ts`
- Create: `packages/web/client/local-compare-page.ts`
- Modify: `packages/web/src/style.css`

**Interfaces:**
- 生成静态壳页：`/guide.html`、`/shortlist.html`、`/compare/local.html`（后两者加 `meta robots noindex`）
- 首页/车系页导航：`/guide.html` 新手选车、`/shortlist.html` 我的候选、`/compare/local.html` 本地对比
- 车系页每个配置卡有 `<button class="add-candidate" data-trim-id="...">加入候选</button>`，点击后调用 `addToShortlist`，已满/已存在给出文字提示
- 引导页：表单字段 `#g-budget`（必选）、`#g-body`、`#g-energy`、`#g-seats`、`#g-focus`；参数与 URL 查询串双向同步（`history.replaceState`）；结果区 `#guide-results` 展示按 `prioritizedGroups(focus)` 排序的分组摘要（价格、车身、能源、座位、续航等）与“加入候选/查看车系”链接；展示数量但不排序
- 候选清单页：从 localStorage 读取，展示每个候选（名称、指导价、关键参数、移除按钮），最多 4 个；`#shortlist-compare` 链接到 `/compare/local.html?ids=a,b`（少于 2 个时禁用并提示）；每个候选下方渲染 `buildChecklist` 全部 6 组并提供 `#print-checklist` 触发 `window.print()`；打印样式隐藏导航/按钮
- 本地对比页：读取 `?ids=`，校验 2–4 个且都存在，否则显示错误提示；fetch `/api/trims.json`，用 `compareTrims` + `differences-only` 开关渲染（同现有对比表交互，但无 best/facts）；参数名链接词典；可移除/返回候选清单

- [ ] **Step 1: 实现浏览器模块**

把页面逻辑拆入三个 client 文件并从 `app.ts` 按 DOM 存在与否初始化；所有动态文本用 `textContent` 创建，禁止把数据拼进 `innerHTML`。localStorage 读写全部走 `shortlist.ts` 纯逻辑。处理 fetch 失败与无效 URL 参数。

- [ ] **Step 2: 更新生成器与样式**

`generate.ts` 增加三个壳页渲染与导航链接、配置卡按钮；`style.css` 增加引导表单、结果卡片、候选清单、清单打印、本地对比表和移动端折行样式。打印 `@media print` 隐藏站点头/尾/按钮。

- [ ] **Step 3: 构建验证**

Run: `npm test && npm run typecheck && npm run build:web`
Expected: PASS；`packages/web/dist/guide.html`、`shortlist.html`、`compare/local.html` 存在；`packages/web/dist/compare` 仅含精选静态页。

- [ ] **Step 4: 手工冒烟**

Run: `PORT=4173 npm run dev:web`（另开浏览器/curl）验证：`/api/trims.json` 可访问；`/guide.html?budget=15-20&body=suv` 正常渲染；`/compare/local.html?ids=xiaomi-yu7-2025-rwd,tesla-model-y-2025-rwd` 渲染对比；非法 ids 显示提示。完成后停止服务。

- [ ] **Step 5: 提交**

```bash
git add packages/web
git commit -m "feat(web): add guide, local shortlist, multi-trim compare and store checklist pages"
```

---

### Task 7: 内部销量选品数据与抓取脚本

**Files:**
- Create: `internal/sales/README.md`
- Create: `internal/sales/fetch-rank.mjs`
- Create: `internal/sales/analyze.mjs`
- Create: `internal/sales/sales-raw-2026.json`（来自 `/tmp/opencode/sales_raw.json`）
- Create: `internal/sales/top20-series-2026.json`
- Modify: `package.json`（脚本 `sales:analyze`）
- Test: `tests/internal.test.ts`

**Interfaces:**
- `sales-raw-2026.json`：2026-01 至 2026-11 每月懂车帝新能源排行原始记录（union 新能源类型 1–4 后按车系去重）
- `top20-series-2026.json`：
  ```json
  {
    "period": "2026-01..2026-11",
    "rule": "每月指导价区间与15-30万有交集的车型取销量Top20，按月数降序、并列按单月最高销量降序",
    "series": [
      { "name": "小米YU7", "brand": "小米汽车", "slugHint": "xiaomi-yu7", "monthsInTop20": 11, "maxMonthlySales": 37869, "inTop20": true, "inFullTier": true }
    ]
  }
  ```
  共 58 项；`inTop20` 标记是否进入 Top20 月份数前 20（并列按单月最高销量）；`slugHint` 仅辅助建文件
- `fetch-rank.mjs` 可重跑抓取（不随站点构建执行）；`analyze.mjs` 从 raw 生成 `top20-series-2026.json`，输出与设计数字一致：58 车系、前 19 个 ≥5 个月、第 20 名来自 4 个月组且按单月最高销量
- `tests/internal.test.ts`：58 项、恰好 20 项 `inFullTier: true`、清单包含现有样板中的 Model Y / 理想 L6 / 小米 YU7（乐道 L60 / 小鹏 G6 作为额外保留车系不在清单内）、`internal/` 不在 `packages/web/dist/`

- [ ] **Step 1: 迁移数据与脚本**

复制 `/tmp/opencode/sales_raw.json` 为 `internal/sales/sales-raw-2026.json`，参考 `/tmp/opencode/analyze.mjs` 整理成 `analyze.mjs` 生成清单 JSON。README 说明这是内部选品数据、不得导入 `data/` 作为公开来源。

- [ ] **Step 2: 运行分析并核对**

Run: `npm run sales:analyze`
Expected: 输出 58 车系、20 个 full 档车系；名单与设计记录一致。

- [ ] **Step 3: 写测试并运行**

Run: `node --import tsx --test tests/internal.test.ts`
Expected: PASS。

- [ ] **Step 4: 提交**

```bash
git add internal/sales package.json tests/internal.test.ts
git commit -m "chore: add internal sales selection data and scripts"
```

---

### Task 8: 样板分支数据（轿车 / MPV / 插混 / 6–7 座）

**Files:**
- Create: `data/series/xiaomi-su7.yaml`
- Create: `data/series/lynk-co-08-em-p.yaml`（或与 `slugHint` 一致的 slug）
- Create: `data/series/wey-gaoshan-phev.yaml`
- Create: `data/series/geely-galaxy-m9.yaml`
- Create: `data/series/li-i6.yaml`
- Create: `data/series/leapmotor-c11.yaml`
- Test: 现有 `tests/data.test.ts` 数据集校验自动覆盖

**Interfaces:**
- 6 个车系取 `top20-series-2026.json` 中对应项，`coverage: core`
- 每个车系录入全部主力在售配置；每个配置 15 个核心字段完整；每个来源为品牌官网或工信部公告，逐配置绑定 `sourceIds`，`retrievedAt` 2026-12-31
- 覆盖分支：小米 SU7（轿车/纯电/5 座）、魏牌高山（MPV/插混/6–7 座）、领克 08 EM-P（SUV/插混/5 座）、银河 M9（SUV/6 座）、理想 i6（SUV/纯电）、零跑 C11（SUV/纯电）

- [ ] **Step 1: 按官网/工信部逐条录入 6 个车系**

每个文件包含 `coverage: core`、官方来源、全部主力在售 trim 与 15 核心字段。缺失或官网未公布的核心字段先查工信部申报信息；仍无法核实的配置不要录入，并在提交说明记录原因。价格统一为万元，尺寸 mm，电池 kWh，续航 km，功率 kW，快充 kW。

- [ ] **Step 2: 校验与覆盖率检查**

Run: `npm run validate && npm run coverage && npm test`
Expected: 0 error 0 warning；6 个新车系显示 `[core]`；`npm test` 通过（提示词/引导测试使用真实数据时能筛出轿车、MPV、插混、6 座分支）。

- [ ] **Step 3: 提交**

```bash
git add data/series
git commit -m "data: add core-tier sample series covering sedan, MPV, PHEV and 6-seat branches"
```

---

### Task 9–12: 其余 49 个车系核心字段录入（13 / 12 / 12 / 12 个）

四个任务结构相同，只处理的车系不同。车系范围：`top20-series-2026.json` 中排除已在清单内的现有 3 个样板车系（`li-l6`、`tesla-model-y`、`xiaomi-yu7`；`onvo-l60` 与 `xpeng-g6` 不在 58 清单内，作为额外车系保留）与 Task 8 已录入的 6 个清单车系后，按清单顺序排序的 49 项。最终车系总数 = 58 个清单车系 + 2 个额外样板 = 60。

**Files（每个任务）:**
- Create: `data/series/<slug>.yaml`（13 个）
- Test: 现有数据校验与 `tests/data.test.ts`

**Interfaces:**
- 所有新增车系 `coverage: core`；每车系全部主力在售配置；15 个核心字段完整；仅官网/工信部来源；slug 使用小写连字符并尽量遵循 `slugHint`

- [ ] **Step 1: 确定本批 13 个车系**

Run: `node --import tsx -e "import fs from 'node:fs'; const d=JSON.parse(fs.readFileSync('internal/sales/top20-series-2026.json','utf8')); console.log(d.series.map(s=>s.slugHint).join('\n'))"`
按清单顺序取未完成车系中的第 1–13 / 14–25 / 26–37 / 38–49 个（分别对应 Task 9/10/11/12），在提交说明列出本批 slug。

- [ ] **Step 2: 逐车系录入官网/工信部数据**

按 Task 8 口径录入；每个文件完成后运行 `npm run validate` 检查该批无 error/warning；不把销量、价格区间外的配置或媒体参数写入数据文件。

- [ ] **Step 3: 批次验证**

Run: `npm run validate && npm run coverage && npm test && npm run typecheck`
Expected: 0 error 0 warning；总数逐批达到 24/36/48/60 车系（5 现有 + 6 样板 + 本批累计）。

- [ ] **Step 4: 提交**

```bash
git add data/series
git commit -m "data: add core-tier series batch <N>"
```

---

### Task 13: Top20 常客车系补齐全字段

**Files:**
- Modify: `data/series/*.yaml`（`inFullTier: true` 的 20 个车系 + 若现有 5 中有缺字段一并补齐）
- Test: `tests/data.test.ts`

**Interfaces:**
- 20 个 `inFullTier: true` 车系全部设 `coverage: full` 且 `FIELDS` 全部字段有值；非 full 车系保持 `coverage: core` 且不因扩展字段缺失报错

- [ ] **Step 1: 列出待补齐车系**

Run: `node --import tsx -e "import fs from 'node:fs'; const d=JSON.parse(fs.readFileSync('internal/sales/top20-series-2026.json','utf8')); console.log(d.series.filter(s=>s.inFullTier).map(s=>s.slugHint).join('\n'))"`
确认 20 个车系；排除已是 `coverage: full` 的现有 3 个（Model Y、理想 L6、小米 YU7）后，剩余车系按清单顺序分成 4 组（每组 4–5 个），逐组完成。

- [ ] **Step 2: 逐车系补齐全字段**

按官网配置表/工信部公告给每个 trim 补齐约 60 字段（含扩展字段如后备厢、风阻、电耗、充电时间、悬架、智驾硬件、座舱舒适等）；把 `coverage` 改为 `full`。官网确实未公布的文本/数值字段也必须有真实值；若字段不适用于该车（例如纯电车型无油箱相关字段——当前字段表无此类字段），以现有字段定义和校验规则为准，不编造。每组完成后运行 `npm run validate`。

- [ ] **Step 3: 全量验证与覆盖率**

Run: `npm run validate && npm run coverage && npm test && npm run typecheck`
Expected: 0 error 0 warning；`coverageReport` 中 20 个 full 车系字段填充 100%；总车系 60（58 并集 + 乐道 L60 + 小鹏 G6；现有 3 已在并集内）。

- [ ] **Step 4: 提交（每组一次提交）**

```bash
git add data/series
git commit -m "data: complete full-tier specs for top20 series group <N>"
```

---

### Task 14: 最终集成验证与文档

**Files:**
- Modify: `README.md`
- Modify: `tests/data.test.ts`（如最终数量断言需更新）
- Test: 全部测试与构建

**Interfaces:**
- README 更新：新路径说明（引导→词典→本地候选/对比→到店清单）、公开来源原则、分层覆盖说明、`internal/sales/` 内部性质、常用命令

- [ ] **Step 1: 运行全量检查**

Run: `npm run validate && npm test && npm run typecheck && npm run build`
Expected: 全部通过；`npm run build:web` 输出包含 60 车系页、词典页、引导页、候选清单页、本地对比页与精选静态对比页。

- [ ] **Step 2: 检查公开产物无内部/媒体泄漏**

Run: `grep -RniE "dongchedi|autohome|internal/sales|销量榜" packages/web/dist || true`
Expected: 无输出。再检查 `packages/web/dist/api/cars.json`、`api/trims.json`、`api/compare` 无 `best`、`facts`。

- [ ] **Step 3: 检查引导分支数据可用**

运行构建后本地服务，验证存在可筛出的：轿车、MPV、插混、纯电、5/6/7 座、三个预算区间各至少 1 个配置；`/dictionary.html` 所有参数锚点存在。

- [ ] **Step 4: 更新 README 并提交**

```bash
git add README.md tests/data.test.ts
git commit -m "docs: document newbie path, layered coverage and internal sales data"
```
