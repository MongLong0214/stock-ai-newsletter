import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { fetchApi, formatResult, formatError } from '../fetch-helper.js';

const CONTEXT = `[StockMatrix Theme Comparison]
Compare 2–5 Korean stock market themes side-by-side.
Shows dated TLI observations, stage, 7-day sparkline and stock membership.
Missing observations are null. overlappingStocks covers at least two themes,
commonStocks covers every theme. No historical similarity estimate is published.
Use when the user asks to compare or contrast multiple themes.`;

export const registerCompareThemes = (server: McpServer): void => {
  server.registerTool(
    'compare_themes',
    {
      title: 'Compare Themes',
      description: `Compare 2–5 Korean stock market themes side-by-side with lifecycle scores, daily observations, and overlapping stocks.

Use when the user asks:
- Compare semiconductor and AI themes
- Which stocks appear in all these themes?
- 반도체 vs AI 테마 비교, 공통 종목 확인
- Which theme is stronger right now?
- Do these themes share the same stocks?

Returns dated scores and stocks shared by two or more themes or by all themes.`,
      inputSchema: {
        theme_ids: z
          .array(z.string().uuid())
          .min(2)
          .max(5)
          .describe('Array of 2–5 theme UUIDs to compare'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ theme_ids }) => {
      try {
        const data = await fetchApi<Record<string, unknown>>('/api/tli/compare', {
          ids: theme_ids.join(','),
        });

        return {
          content: [{ type: 'text' as const, text: formatResult(data, CONTEXT) }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text' as const, text: formatError(error) }],
          isError: true,
        };
      }
    }
  );
};
