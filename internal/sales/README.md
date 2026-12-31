# 内部销量选品数据（不对外）

本目录保存 2026 年 1–11 月新能源车月度销量排行原始数据与分析脚本，**仅用于内部选品**：决定车参收录哪些车系以及哪些车系进入 full 档（补齐全字段）。

## 边界（必须遵守）

- 本目录不是公开数据源：**不得把销量数字、排行、榜单来源写入 `data/`、`packages/` 或 `dist/`**。
- 公开参数与来源只允许品牌官网（`official`）与工信部公告（`miit`）；销量数据不进入任何公开页面、JSON API、MCP 或来源标注。
- `internal/` 不应被站点或数据包导入，也不随 `npm run build` 复制进 `packages/web/dist/`。
- 脚本不随站点构建执行（`fetch-rank.mjs` 需要外网）。

## 文件

| 文件 | 说明 |
| --- | --- |
| `sales-raw-2026.json` | 2026-01..2026-11 每月懂车帝新能源排行原始记录：`new_energy_type=1..4` 分页抓取后按 `series_id` 合并去重（同一车系保留单月最高 `count`，并标注 `energyType`）。 |
| `fetch-rank.mjs` | 重新抓取原始数据；校验响应（HTTP 状态、API 错误码、`data.list`/`data.paging`），某月某能源类型 0 条记录或达到分页上限即抛错退出；全部月份成功后才通过临时文件 rename 覆盖 `sales-raw-2026.json`，失败保留原文件。 |
| `analyze.mjs` | 从 `sales-raw-2026.json` 计算 58 个车系并集与分层标记，写入 `top20-series-2026.json`。 |
| `top20-series-2026.json` | 选品清单（58 个车系），按清单顺序供 `data/series/` 分批录入使用。 |

## 口径

1. 每月从原始记录里筛出**指导价区间与 15–30 万有交集**的车系（`min_price <= 30 && max_price >= 15`，单位万元）。
2. 按当月销量 `count` 降序取 Top 20（并列按 `series_id` 升序，保证重跑结果确定）。
3. 11 个月的 Top 20 取并集，共 58 个车系。
4. 并集按进入 Top 20 的月份数降序排列，并列按单月最高销量降序（最终仍并列按 `series_id` 升序）。
5. 排序前 20 个车系 `inTop20` / `inFullTier` 为 `true`，即设计中的“前 20 名补齐全字段（`coverage: full`）”；其余 38 个车系只需 `coverage: core`。
6. 现有样板车系中，特斯拉 Model Y、理想 L6、小米 YU7 已在该并集内；乐道 L60 与小鹏 G6 不在并集内，作为额外保留车系继续保留。

设计文档：`docs/superpowers/specs/2026-12-31-newbie-path-design.md`。

## 用法

重新抓取（需要外网，耗时长）：

```bash
node internal/sales/fetch-rank.mjs
```

重新生成选品清单（从仓库内 `sales-raw-2026.json` 计算，结果确定）：

```bash
npm run sales:analyze
```

脚本会打印并集总数、前 19 名是否 ≥5 个月、第 20 名与 full 档数量，并覆写 `top20-series-2026.json`。预期输出：58 个车系、full 档 20 个；前 19 个进入 Top 20 的月份数均 ≥5，第 20 名来自 4 个月组并按单月最高销量排序。

## `top20-series-2026.json` 字段

```json
{
  "period": "2026-01..2026-11",
  "rule": "每月指导价区间与15-30万有交集的车型取销量Top20，按月数降序、并列按单月最高销量降序",
  "series": [
    {
      "name": "小米YU7",
      "brand": "小米汽车",
      "slugHint": "xiaomi-yu7",
      "monthsInTop20": 11,
      "maxMonthlySales": 37869,
      "inTop20": true,
      "inFullTier": true
    }
  ]
}
```

- `slugHint` 仅辅助在 `data/series/` 下建立文件（小写连字符），不代表公开数据字段。
- `inTop20`：是否进入“进入 Top20 月份数”前 20 名（并列按单月最高销量）；`inFullTier`：是否属于需补齐全字段的前 20 个车系（与 `inTop20` 同口径）。
- 该文件含销量数字，禁止复制到公开目录或对外展示。
