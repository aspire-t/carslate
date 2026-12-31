import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  loadDataset,
  loadReviewDataset,
  type Dataset,
  type ReviewDataset,
} from '@carcompare/data';
import {
  compareTrimsTool,
  filterCarsTool,
  getReviewerViewsTool,
  getTrimDetail,
  searchCars,
  type ToolContext,
} from './tools.js';

function jsonContent(value: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

export function createCarCompareServer(
  dataset: Dataset = loadDataset(),
  reviews: ReviewDataset = loadReviewDataset()
): McpServer {
  const siteUrl = (process.env.SITE_URL || 'https://carcompare.example').replace(/\/$/, '');
  const ctx: ToolContext = { dataset, reviews, siteUrl };

  const server = new McpServer({ name: 'carcompare', version: '0.1.0' });

  server.registerTool(
    'search_cars',
    {
      title: '搜索车型配置',
      description:
        '按关键词（品牌、车系或配置名）搜索 15–30 万新能源车配置。返回配置 id、指导价、能源类型、续航、加速与数据覆盖档位 coverage（core/full）等摘要。只返回数据，不做推荐。',
      inputSchema: {
        query: z.string().optional().describe('关键词，例如“小米”“理想 L6”“Model Y”'),
        limit: z.number().int().min(1).max(50).optional().describe('返回条数，默认 10，最大 50'),
      },
    },
    async (args) => jsonContent(searchCars(ctx, args))
  );

  server.registerTool(
    'get_trim',
    {
      title: '获取单个配置详情',
      description:
        '按配置 id 返回已收录参数（统一单位、中文标签）、数据覆盖档位 coverage（core/full）、来源列表与采集日期。参数均来自品牌官网与工信部公告等公开信息；未收录的字段不出现。',
      inputSchema: {
        id: z.string().describe('配置 id，例如 xiaomi-yu7-2025-rwd'),
      },
    },
    async (args) => {
      const detail = getTrimDetail(ctx, args);
      if (!detail) {
        return jsonContent(
          { error: `未找到配置 id：${args.id}。可先调用 search_cars 或 filter_cars 获取有效 id。` },
          true
        );
      }
      return jsonContent(detail);
    }
  );

  server.registerTool(
    'compare_trims',
    {
      title: '对比多个配置',
      description:
        '对比 2–4 个配置的公开参数，逐项并列各配置的数值与差异，不做优劣标注、排名或推荐。默认仅返回存在差异的参数项。',
      inputSchema: {
        ids: z.array(z.string()).min(2).max(4).describe('2–4 个配置 id，例如 ["xiaomi-yu7-2025-rwd","tesla-model-y-2025-rwd"]'),
        includeSame: z.boolean().optional().describe('是否返回所有参数项，默认 false（仅差异项）'),
      },
    },
    async (args) => {
      const res = compareTrimsTool(ctx, args);
      if (!res.ok) return jsonContent({ error: res.error }, true);
      return jsonContent(res.result);
    }
  );

  server.registerTool(
    'filter_cars',
    {
      title: '按条件筛选配置',
      description:
        '按价格区间、能源类型（bev/phev/erev/hev）、车身形式（sedan/suv/mpv/hatchback）、座位数、最低续航和排序方式筛选配置，返回结果含数据覆盖档位 coverage（core/full）。只返回数据，不做推荐。',
      inputSchema: {
        query: z.string().optional().describe('可选关键词'),
        minPrice: z.number().optional().describe('最低指导价（万元）'),
        maxPrice: z.number().optional().describe('最高指导价（万元）'),
        energyType: z.enum(['bev', 'phev', 'erev', 'hev']).optional().describe('能源类型'),
        bodyType: z.enum(['sedan', 'suv', 'mpv', 'hatchback']).optional().describe('车身形式'),
        seats: z.number().int().optional().describe('座位数'),
        minRange: z.number().optional().describe('最低 CLTC 纯电续航（km）'),
        sort: z
          .enum(['price_asc', 'price_desc', 'range_desc', 'accel_asc'])
          .optional()
          .describe('排序：价格升序/降序、续航降序、加速快至慢'),
      },
    },
    async (args) => jsonContent(filterCarsTool(ctx, args))
  );

  server.registerTool(
    'get_reviewer_views',
    {
      title: '获取车评人对某车系的观点',
      description:
        '按车系 slug 或名称返回车评人在原评测中的观点转述，按固定维度分组并附车评人、平台、发布日期与原文链接。只返回车评人观点与出处，不汇总评分、结论或推荐。',
      inputSchema: {
        series: z.string().describe('车系 slug 或名称，例如 li-l6、小米YU7'),
        dimension: z
          .enum(['space', 'range', 'smart', 'comfort', 'power', 'other'])
          .optional()
          .describe('可选维度：space/range/smart/comfort/power/other'),
      },
    },
    async (args) => jsonContent(getReviewerViewsTool(ctx, args))
  );

  return server;
}

async function main(): Promise<void> {
  const server = createCarCompareServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[carcompare-mcp] stdio server ready');
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) {
  main().catch((err) => {
    console.error('[carcompare-mcp] fatal:', err);
    process.exit(1);
  });
}
