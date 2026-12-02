#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ZodTypeAny } from "zod";
import { jsonSchemaToZod } from "./schema.js";
import { executeHttpTool } from "./http.js";
import { tools } from "./tools.js";

const VERSION = "__VERSION__";
const SERVER_NAME = "__SERVER_NAME__";

const server = new McpServer({
  name: SERVER_NAME,
  version: VERSION,
});

for (const tool of tools) {
  const properties = tool.inputSchema.properties ?? {};
  const required = new Set(tool.inputSchema.required ?? []);
  const shape: Record<string, ZodTypeAny> = {};

  for (const [key, property] of Object.entries(properties)) {
    let validator = jsonSchemaToZod(property);
    if (!required.has(key)) validator = validator.optional();
    shape[key] = validator;
  }

  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: shape,
      annotations: {
        destructiveHint: Boolean(tool.destructive),
        openWorldHint: true,
        readOnlyHint: tool.method === "GET",
      },
    },
    async (args: unknown) => {
      try {
        const result = await executeHttpTool(tool, (args ?? {}) as Record<string, unknown>);
        return {
          content: [{ type: "text" as const, text: result.text }],
          isError: result.isError,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "The request failed.";
        console.error(`[${tool.name}] ${message}`);
        return {
          content: [
            {
              type: "text" as const,
              text: `Tool "${tool.name}" failed: ${message}`,
            },
          ],
          isError: true,
        };
      }
    },
  );
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`${SERVER_NAME} MCP server running on stdio (${tools.length} tools).`);
}

main().catch((error) => {
  console.error("Fatal server error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
