# 车参 CarCompare

15–30 万新能源车的公开参数对比数据层：**公开对比页获取用户，MCP / 静态 JSON API 传递数据**；另提供车评人观点转述与可选的站内对话助手。

- 车辆参数只来自品牌官网与工信部公告，不抓取汽车之家、懂车帝等第三方平台；每条参数标注 `sourceIds`、来源 URL 与采集日期。
- 车评人观点只做中性转述并保留原文链接，不评分、不打分、不排名、不推荐购买哪辆；第三方平台名仅出现在观点内容与原文链接中，不进入车辆参数 API。
- 对比结论由确定性引擎生成，只陈述数据差异，不做主观推荐、不编造内容。
- 不收集手机号、不做询价/销售线索、无广告、无 UGC。

## 目录结构

```
data/series/*.yaml        车系数据（品牌、车系、来源、配置参数）
data/reviewers.yaml       首批车评人名单（id、姓名）
data/reviews/<slug>.yaml  车系对应的车评人观点转述
packages/data             字段定义、加载、校验、对比引擎、筛选查询、观点校验与查询
packages/web              静态站生成（SSR HTML + JSON-LD + sitemap + 静态 API）
packages/mcp              MCP stdio 服务（search_cars/get_trim/compare_trims/filter_cars/get_reviewer_views）
packages/assistant        站内对话助手 HTTP 服务（可选，依赖 LLM 配置）
tests                     Node 原生测试
```

## 常用命令

```bash
npm install
npm run validate     # 校验数据格式、必填字段、来源引用、数值范围与车评人观点
npm run coverage     # 字段填充率报告
npm test             # 对比引擎、校验、查询、观点、MCP、助手与静态产物测试
npm run typecheck
npm run build        # 构建静态站与 MCP 服务
npm run dev:web      # 本地预览静态站（默认 http://localhost:4173）
npm run dev:assistant  # 启动站内对话助手服务（默认 http://localhost:8787）
```

构建产物：

- 静态站：`packages/web/dist/`（部署时将整个目录上传到任意静态托管；可用 `SITE_URL=https://你的域名 npm run build:web` 指定规范域名，用于 canonical / sitemap / JSON-LD）
- MCP 服务：`packages/mcp/dist/server.js`
- 站内助手页：仅当构建时设置 `CHAT_API_URL` 才生成 `assistant.html` 与 `assets/assistant.js`，并在导航、新手选车页与车系页出现入口

## 数据维护

在 `data/series/<slug>.yaml` 中新增或修改车系：

```yaml
brand: 小米汽车
series: YU7
slug: xiaomi-yu7
sources:
  - id: yu7-official
    type: official      # 只允许 official（品牌官网）或 miit（工信部公告）
    title: 小米汽车官网 YU7 车型页
    url: https://www.xiaomiev.com/yu7
    retrievedAt: "2026-12-30"
trims:
  - id: xiaomi-yu7-2025-rwd   # 全局唯一，小写连字符
    name: 2025款 超长续航后驱版
    sourceIds: [yu7-official]
    specs:
      price: 25.35    # 单位统一：价格万元、尺寸 mm、续航 km、功率 kW、时间 s/min
      # ... 必填字段见 packages/data/src/fields.ts
```

字段清单、单位、枚举中文名、更优方向（`direction`）与取值范围全部定义在
`packages/data/src/fields.ts`。

### 车评人观点

`data/reviewers.yaml` 维护首批车评人名单，每位包含唯一 `id` 与 `name`：

```yaml
reviewers:
  - id: hanlu
    name: 韩路
```

`data/reviews/<series-slug>.yaml` 按车系录入车评人评测，车系 slug 必须存在于 `data/series/`：

```yaml
seriesSlug: xiaomi-yu7
reviews:
  - id: xiaomi-yu7-hanlu-20250626   # 全局唯一
    reviewerId: hanlu               # 必须是 reviewers.yaml 中的 id
    platform: bilibili              # bilibili/douyin/weibo/xiaohongshu/dongchedi/autohome/other
    title: 视频标题                  # 原评测标题
    url: https://www.bilibili.com/video/BV...
    publishedAt: "2025-06-26"       # YYYY-MM-DD
    type: video                     # video 或 article
    points:
      - dimension: space            # space/range/smart/comfort/power/other
        summary: 该车评人评测了小米YU7的内饰空间  # 中性转述，不超过 80 个汉字
        timestamp: "21:25"          # 可选，仅视频可填，仅作展示，不改变原链接
```

录入规则：只收录实际可打开的评测，不编造链接或观点；`summary` 只做中性转述，不写评分、推荐或购买结论；每条评测至少包含 1 个 `points`；`reviewerId` 只能来自 `data/reviewers.yaml`。维度固定对应空间（`space`）、续航补能（`range`）、智驾（`smart`）、舒适座舱（`comfort`）、动力驾驶（`power`）与其他（`other`）。

## 静态站页面

- `/` 首页：关键词/能源/预算/排序筛选（服务端渲染 + 客户端增强）
- `/series/<slug>.html` 车系页：配置卡片、车系内对比、来源与采集日期；有车评人观点时显示「车评人怎么看这辆车」区块（锚点 `#reviewer-views`），按维度分组、组内按发布日期倒序，不评分、不排序、不推荐
- `/compare/<a>-vs-<b>.html` 双车对比页：逐项并列参数对比表、差异项与来源，不标注优劣
- `/guide.html` 新手选车：按预算、车身、能源、座位等硬条件筛选，不排序、不打分
- `/shortlist.html` 我的候选、`/compare/local.html` 本地对比、`/dictionary.html` 参数解读
- `/api/cars.json`、`/api/trims.json`、`/api/series/<slug>.json`、`/api/compare/<pair>.json` 静态 JSON API
- `/api/reviews/<slug>.json`（所有车系均生成，无观点时 `dimensions` 为空数组）与 `/api/reviews/index.json`（仅列有观点车系，按数据集顺序；`generatedAt` 与 `updatedAt` 同值）
- `/assistant.html` 问车参对话页（仅构建时设置 `CHAT_API_URL` 后存在，不写入 sitemap）
- `/sitemap.xml`、`/robots.txt`

## MCP 服务

MCP 服务通过 stdio 提供五个工具，返回 JSON 文本，均带来源/日期或免责声明：

| 工具 | 说明 |
| --- | --- |
| `search_cars` | 按关键词搜索配置，返回 id、价格、能源、续航等摘要 |
| `get_trim` | 按配置 id 返回完整参数（统一单位、中文标签）、来源与采集日期 |
| `compare_trims` | 对比 2–4 个配置，返回逐项差异（`includeSame` 可返回全部），不标注优劣 |
| `filter_cars` | 按价格区间、能源类型、车身、座位数、最低续航筛选并排序 |
| `get_reviewer_views` | 按车系（可选维度）返回车评人观点转述、出处与免责声明；结果含 `status`（`ok`/`no_match`/`ambiguous`/`no_reviews`）、`matches`/`series`、`dimensions`、`disclaimer`、`usage`；必须注明车评人、平台、日期与原文链接，不得汇总成评分或推荐 |

在支持 MCP 的客户端（如 OpenCode）中配置：

```json
{
  "mcp": {
    "carcompare": {
      "type": "local",
      "command": ["node", "/path/to/carcompare/packages/mcp/dist/server.js"],
      "enabled": true
    }
  }
}
```

开发时可直接运行：`node --import tsx packages/mcp/src/server.ts`。
通过环境变量 `CARCOMPARE_DATA_DIR` 可指定其他数据目录，`SITE_URL` 用于拼接页面链接。

## 站内对话助手

`packages/assistant` 是一个独立的 Node HTTP 服务，复用 `@carcompare/data` 的参数与观点查询能力，不依赖 `packages/mcp`。它只依据车参公开数据回答问题，不评分、不排名、不推荐购买哪辆；引用车评人观点时逐条注明车评人、平台、发布日期与原文链接。

启动：

```bash
LLM_BASE_URL=https://你的模型网关/v1 \
LLM_API_KEY=你的密钥 \
LLM_MODEL=模型名 \
npm run dev:assistant
```

环境变量：

- 模型配置（三者都非空才视为已配置）：`LLM_BASE_URL`（OpenAI 兼容 `/chat/completions` 基础地址）、`LLM_API_KEY`、`LLM_MODEL`。未配置时 `GET /api/health` 返回 `configured: false`，`POST /api/chat` 返回 503
- `PORT`：助手服务监听端口，默认 `8787`
- `WEB_DIST`：静态站产物目录，默认 `packages/web/dist/`
- `SITE_URL`：工具返回的页面链接所用站点地址，默认 `https://carcompare.example`
- `ALLOWED_ORIGIN`：需要跨域调用时允许的来源；为空则不强加 CORS 响应头
- `TRUST_PROXY=1`：信任反向代理的 `X-Forwarded-For` 作为限流客户端 IP
- 可选限制：`MAX_BODY_BYTES`、`MAX_MESSAGES`、`MAX_MESSAGE_CHARS`、`MAX_TOOL_ROUNDS`、`REQUEST_TIMEOUT_MS`、`RATE_LIMIT_PER_MINUTE`

接口：

- `GET /api/health`：返回 `{ "status": "ok", "configured": true|false }`
- `POST /api/chat`：请求体 `{ "messages": [{ "role": "user"|"assistant", "content": "..." }] }`，以 SSE 返回 `data: { "type": "status"|"delta"|"error"|"done", ... }` 事件；服务端无状态、不落库，对话历史由浏览器 `sessionStorage` 保存

助手服务启动时加载一次数据，修改 `data/` 后需重启进程。

静态站构建时设置 `CHAT_API_URL` 才会生成助手页并显示入口，例如：

```bash
CHAT_API_URL=/api/chat npm run build:web
```

`CHAT_API_URL` 是页面客户端直接请求的完整对话接口地址（同源可写 `/api/chat`，跨源可写完整 URL；助手页会推导 `/api/health` 地址做可用性检查）。不设置时产物中不包含助手页与「问车参」入口。

## 设计边界（V1）

- 只覆盖 15–30 万新能源车细分，当前收录 11 个车系、33 个配置（目标扩到约 30 车系、120 配置）。
- 不做账号、询价、经销商报价、UGC、广告、全市场覆盖；不做站内评分、排名或购买推荐。
- 车辆参数为人工从品牌官网与工信部公告整理，车评人观点为人工转述并附原链接，均存在滞后可能；页面与 API 均提示以官方最新公布与原评测实车为准。
