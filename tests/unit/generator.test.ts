import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ToolDefinition } from "@relay/shared";
import {
  connectionSnippet,
  defaultEntryPath,
  generateProject,
  type GenerateProjectInput,
} from "@relay/mcp-generator";

const apiTool: ToolDefinition = {
  id: "get-products",
  name: "list_products",
  title: "List products",
  description: "Lists products from the demo catalog.",
  source: "api",
  inputSchema: {
    type: "object",
    properties: { limit: { type: "integer" } },
    required: [],
  },
  http: {
    method: "GET",
    path: "/products",
    baseUrl: "https://api.example.com",
    parameters: [{ name: "limit", in: "query", required: false, schema: { type: "integer" } }],
    bodyMode: "none",
    destructive: false,
  },
  enabled: true,
};

const browserTool: ToolDefinition = {
  id: "load-orders",
  name: "load_orders",
  title: "Load orders",
  description: "Clicks Load orders and returns the page text.",
  source: "browser",
  inputSchema: { type: "object", properties: {}, required: [] },
  browser: {
    startUrl: "http://127.0.0.1:4320/",
    steps: [
      { id: "goto", type: "goto", label: "Open", url: "http://127.0.0.1:4320/" },
      {
        id: "click",
        type: "click",
        label: "Click Load orders",
        locator: { by: "role", value: "button", role: "button" },
      },
    ],
    resultMode: "text",
    timeoutMs: 45000,
  },
  enabled: true,
};

function input(overrides: Partial<GenerateProjectInput>): GenerateProjectInput {
  return {
    projectId: "11111111-1111-1111-1111-111111111111",
    name: "Test Server",
    slug: "test-server",
    description: "Fixture server.",
    sourceType: "openapi",
    config: {
      auth: { type: "bearer" },
      baseUrl: "https://api.example.com",
      timeoutMs: 45000,
    },
    tools: [apiTool],
    projectPath: "",
    entryPath: "",
    ...overrides,
  };
}

describe("generateProject", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "relay-gen-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes a complete, standalone API server project", async () => {
    const projectPath = path.join(dir, "api-server");
    const generated = await generateProject(
      input({ projectPath, entryPath: defaultEntryPath(projectPath) }),
    );

    expect(generated.toolCount).toBe(1);
    expect(generated.entryPath).toBe(path.join(projectPath, "dist", "index.js"));
    expect(generated.files).toEqual(
      expect.arrayContaining([
        "package.json",
        "tsconfig.json",
        "src/index.ts",
        "src/http.ts",
        "src/tools.ts",
        "src/schema.ts",
        ".env.example",
        "README.md",
        ".relay.json",
      ]),
    );

    const pkg = JSON.parse(await readFile(path.join(projectPath, "package.json"), "utf8"));
    expect(pkg.type).toBe("module");
    expect(pkg.scripts.build).toBe("tsc -p tsconfig.json");
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeTruthy();

    const tools = await readFile(path.join(projectPath, "src", "tools.ts"), "utf8");
    expect(tools).toContain("list_products");
    expect(tools).toContain("/products");
    expect(tools).not.toContain("super-secret-token");

    const index = await readFile(path.join(projectPath, "src", "index.ts"), "utf8");
    expect(index).toContain("@modelcontextprotocol/sdk/server/mcp.js");
    expect(index).toContain("StdioServerTransport");

    const env = await readFile(path.join(projectPath, ".env.example"), "utf8");
    expect(env).toContain("RELAY_AUTH_TYPE");
    expect(env).toContain("RELAY_BASE_URL");
  });

  it("writes a browser server project with the Playwright engine", async () => {
    const projectPath = path.join(dir, "site-server");
    const generated = await generateProject(
      input({
        sourceType: "website",
        tools: [browserTool],
        config: { auth: { type: "browser" }, timeoutMs: 45000 },
        projectPath,
        entryPath: defaultEntryPath(projectPath),
      }),
    );

    expect(generated.toolCount).toBe(1);
    expect(generated.files).toEqual(
      expect.arrayContaining(["src/actions.ts", "src/browser.ts", "src/index.ts"]),
    );

    const pkg = JSON.parse(await readFile(path.join(projectPath, "package.json"), "utf8"));
    expect(pkg.dependencies.playwright).toBeTruthy();

    const actions = await readFile(path.join(projectPath, "src", "actions.ts"), "utf8");
    expect(actions).toContain("load_orders");
    expect(actions).toContain("http://127.0.0.1:4320/");

    const browser = await readFile(path.join(projectPath, "src", "browser.ts"), "utf8");
    expect(browser).toContain("RELAY_BROWSER_PROFILE");
    expect(browser).toContain("chromium");
  });

  it("refuses to generate without enabled tools", async () => {
    const projectPath = path.join(dir, "empty");
    await expect(
      generateProject(
        input({
          tools: [{ ...apiTool, enabled: false }],
          projectPath,
          entryPath: defaultEntryPath(projectPath),
        }),
      ),
    ).rejects.toThrow(/at least one tool/i);
  });

  it("never writes secret values to disk", async () => {
    const projectPath = path.join(dir, "secret-check");
    await generateProject(
      input({
        projectPath,
        entryPath: defaultEntryPath(projectPath),
        config: {
          auth: {
            type: "bearer",
          },
          baseUrl: "https://api.example.com",
          timeoutMs: 45000,
        },
      }),
    );

    for (const file of ["src/index.ts", "src/http.ts", "src/tools.ts", "README.md", ".relay.json"]) {
      const content = await readFile(path.join(projectPath, file), "utf8");
      expect(content).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{20,}/);
    }
  });
});

describe("connectionSnippet", () => {
  it("emits a valid MCP client configuration", () => {
    const snippet = JSON.parse(connectionSnippet("test-server", "C:\\relay\\dist\\index.js"));
    expect(snippet.mcpServers["test-server"]).toMatchObject({
      command: "node",
      args: ["C:\\relay\\dist\\index.js"],
    });
  });
});

describe("defaultEntryPath", () => {
  it("points at the compiled entry", () => {
    const entry = defaultEntryPath(path.join("tmp", "proj"));
    expect(entry.endsWith(path.join("dist", "index.js"))).toBe(true);
  });
});
