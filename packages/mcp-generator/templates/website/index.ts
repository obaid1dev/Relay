#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { runBrowserAction } from "./browser.js";
import { actions } from "./actions.js";

const VERSION = "__VERSION__";
const SERVER_NAME = "__SERVER_NAME__";

const server = new McpServer({
  name: SERVER_NAME,
  version: VERSION,
});

for (const action of actions) {
  const paramNames = new Set<string>();
  for (const step of action.steps) {
    if (step.useParam && step.paramName) paramNames.add(step.paramName);
  }
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const name of paramNames) {
    shape[name] = z.string().min(1).describe(`Value for the "${name}" field in this action.`);
  }

  server.registerTool(
    action.name,
    {
      title: action.title,
      description: action.description,
      inputSchema: shape,
      annotations: {
        destructiveHint: Boolean(action.destructive),
        openWorldHint: true,
        readOnlyHint: false,
      },
    },
    async (args: unknown) => {
      const input = (args ?? {}) as Record<string, unknown>;
      for (const name of paramNames) {
        if (typeof input[name] !== "string" || !(input[name] as string).trim()) {
          return {
            content: [{ type: "text" as const, text: `Missing required input "${name}".` }],
            isError: true,
          };
        }
      }
      try {
        const result = await runBrowserAction(action, input);
        return {
          content: result.imageBase64
            ? [
                { type: "text" as const, text: result.text },
                { type: "image" as const, data: result.imageBase64, mimeType: "image/png" },
              ]
            : [{ type: "text" as const, text: result.text }],
          isError: result.isError,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "The browser action failed.";
        console.error(`[${action.name}] ${message}`);
        return {
          content: [{ type: "text" as const, text: `Tool "${action.name}" failed: ${message}` }],
          isError: true,
        };
      }
    },
  );
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `${SERVER_NAME} MCP server running on stdio (${actions.length} browser tools). The Chromium profile is loaded from RELAY_BROWSER_PROFILE.`,
  );
}

main().catch((error) => {
  console.error("Fatal server error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
