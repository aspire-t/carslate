# 车参 CarCompare

15–30 万新能源车的公开参数对比数据层：**公开对比页获取用户，MCP / 静态 JSON API 传递数据**。

- 数据只来自品牌官网与工信部公告，不抓取汽车之家、懂车帝等第三方平台；每条参数标注 `sourceIds`、来源 URL 与采集日期。
- 对比结论由确定性引擎生成，只陈述数据差异，不做主观推荐、不编造内容。
- 不收集手机号、不做询价/销售线索、无广告、无 UGC。

## 目录结构

```
data/series/*.yaml        车系数据（品牌、车系、来源、配置参数）
packages/data             字段定义、加载、校验、对比引擎、筛选查询
packages/web              静态站生成（SSR HTML + JSON-LD + sitemap + 静态 API）
packages/mcp              MCP stdio 服务（search_cars/get_trim/compare_trims/filter_cars）
tests                     Node 原生测试
```

## 常用命令

```bash
npm install
npm run validate     # 校验数据格式、必填字段、来源引用与数值范围
npm run coverage     # 字段填充率报告
npm test             # 对比引擎、校验、查询与 MCP 端到端测试
npm run typecheck
npm run build        # 构建静态站与 MCP 服务
npm run dev:web      # 本地预览静态站（默认 http://localhost:4173）
```

构建产物：

- 静态站：`packages/web/dist/`（部署时将整个目录上传到任意静态托管；可用 `SITE_URL=https://你的域名 npm run build:web` 指定规范域名，用于 canonical / sitemap / JSON-LD）
- MCP 服务：`packages/mcp/dist/server.js`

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

## 静态站页面

- `/` 首页：关键词/能源/预算/排序筛选（服务端渲染 + 客户端增强）
- `/series/<slug>.html` 车系页：配置卡片、车系内对比、来源与采集日期
- `/compare/<a>-vs-<b>.html` 双车对比页：确定性结论、分组参数对比表、更优项标注、来源
- `/api/cars.json`、`/api/series/<slug>.json`、`/api/compare/<pair>.json` 静态 JSON API
- `/sitemap.xml`、`/robots.txt`

## MCP 服务

MCP 服务通过 stdio 提供四个工具，返回 JSON 文本，均带来源/日期或免责声明：

| 工具 | 说明 |
| --- | --- |
| `search_cars` | 按关键词搜索配置，返回 id、价格、能源、续航等摘要 |
| `get_trim` | 按配置 id 返回完整参数（统一单位、中文标签）、来源与采集日期 |
| `compare_trims` | 对比 2–4 个配置，返回确定性结论与差异项（`includeSame` 可返回全部） |
| `filter_cars` | 按价格区间、能源类型、车身、座位数、最低续航筛选并排序 |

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

## 设计边界（V1）

- 只覆盖 15–30 万新能源车细分，当前试点 5 个热门车系、13 个配置（目标扩到约 30 车系、120 配置）。
- 不做账号、询价、经销商报价、UGC、广告、全市场覆盖。
- 参数为人工从品牌官网与工信部公告整理，存在滞后可能；页面与 API 均提示以官方最新公布为准。
