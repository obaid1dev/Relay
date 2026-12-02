import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { ToolTestResult } from "@relay/shared";
import { access } from "node:fs/promises";

function cleanEnv(extra: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") result[key] = value;
  }
  for (const [key, value] of Object.entries(extra)) result[key] = value;
  result.FORCE_COLOR = "0";
  result.NO_COLOR = "1";
  return result;
}

function sanitize(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, "Basic [redacted]")
    .replace(/((?:api[-_]?key|token|authorization|secret)\s*["']?\s*[:=]\s*["']?)([^\s"',}]+)/gi, "$1[redacted]")
    .slice(-4000);
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface ToolTestOptions {
  entryPath: string;
  cwd: string;
  env: Record<string, string>;
  toolName: string;
  args: Record<string, unknown>;
  timeoutMs?: number;
}

/**
 * Cold starts can take a while on Windows: antivirus scans the freshly
 * installed node_modules the first time a project runs. A real crash still
 * fails fast because the transport reports the exit, so a generous handshake
 * ceiling only covers slow first launches.
 */
const HANDSHAKE_TIMEOUT_MS = 60_000;

export async function testTool(options: ToolTestOptions): Promise<ToolTestResult> {
  const started = Date.now();
  const testedAt = new Date().toISOString();
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 45000, 3000), 300000);

  try {
    await access(options.entryPath);
  } catch {
    return {
      ok: false,
      toolName: options.toolName,
      durationMs: Date.now() - started,
      error: "The compiled server is missing. Install dependencies and build the project first.",
      testedAt,
    };
  }

  let stderr = "";
  const client = new Client({ name: "relay-test-client", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [options.entryPath],
    cwd: options.cwd,
    env: cleanEnv(options.env),
    stderr: "pipe",
  });

  transport.stderr?.on("data", (chunk: Buffer) => {
    stderr = sanitize(stderr + chunk.toString("utf8"));
  });

  try {
    await withTimeout(
      client.connect(transport),
      HANDSHAKE_TIMEOUT_MS,
      "The server did not complete the MCP handshake within 60 seconds. Try the test once more; a brand-new build can be slow to launch the first time.",
    );
    const result = await withTimeout(
      client.callTool({ name: options.toolName, arguments: options.args }),
      timeoutMs,
      `The tool did not finish within ${timeoutMs}ms.`,
    );

    const isError = Boolean((result as { isError?: boolean }).isError);
    return {
      ok: !isError,
      toolName: options.toolName,
      durationMs: Date.now() - started,
      content: (result as { content?: unknown }).content,
      error: isError ? extractText(result) || "The tool returned an error result." : undefined,
      stderrTail: stderr || undefined,
      testedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The tool test failed.";
    const friendly = /Cannot find (module|package)/i.test(message)
      ? "The generated server is missing dependencies. Run Install dependencies in the project, then try again."
      : /ENOENT/i.test(message)
        ? "Node could not find the generated entry file. Build the project and try again."
        : message;
    return {
      ok: false,
      toolName: options.toolName,
      durationMs: Date.now() - started,
      error: sanitize(friendly),
      stderrTail: stderr || undefined,
      testedAt,
    };
  } finally {
    await withTimeout(client.close(), 3000, "close timeout").catch(() => undefined);
  }
}

function extractText(result: unknown): string {
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return "";
  return content
    .map((item) => (item && typeof item === "object" && "text" in item ? String((item as { text: unknown }).text) : ""))
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
}

export async function listTools(options: {
  entryPath: string;
  cwd: string;
  env: Record<string, string>;
  timeoutMs?: number;
}): Promise<{ name: string; description?: string }[]> {
  const client = new Client({ name: "relay-inspector", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [options.entryPath],
    cwd: options.cwd,
    env: cleanEnv(options.env),
    stderr: "pipe",
  });
  try {
    await withTimeout(client.connect(transport), HANDSHAKE_TIMEOUT_MS, "MCP handshake timed out.");
    const result = await withTimeout(
      client.listTools(),
      options.timeoutMs ?? 20000,
      "Listing tools timed out.",
    );
    return result.tools.map((tool) => ({ name: tool.name, description: tool.description }));
  } finally {
    await withTimeout(client.close(), 3000, "close timeout").catch(() => undefined);
  }
}
