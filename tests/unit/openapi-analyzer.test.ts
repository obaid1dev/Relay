import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import {
  analyzeApiSource,
  analyzeOpenApi,
  createManualHttpTool,
  parseDocumentText,
  SpecParseError,
  validateOpenApiDocument,
} from "@relay/api-analyzer";

const spec = {
  openapi: "3.1.0",
  info: { title: "Test Catalog", description: "Fixture API", version: "2.0.0" },
  servers: [{ url: "https://api.example.com/v1" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer" },
      apiKey: { type: "apiKey", in: "header", name: "X-API-Key" },
    },
    schemas: {
      Product: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" }, price: { type: "number" } },
      },
    },
  },
  paths: {
    "/products": {
      get: {
        operationId: "list_products",
        summary: "List products",
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", maximum: 100 } },
          { name: "page", in: "query", schema: { type: "integer" } },
        ],
        responses: { "200": { description: "ok" } },
      },
      post: {
        operationId: "create_product",
        summary: "Create product",
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/Product" } },
          },
        },
        responses: { "201": { description: "created" } },
      },
    },
    "/products/{id}": {
      get: {
        operationId: "get_product",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "ok" } },
      },
      delete: {
        operationId: "delete_product",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "204": { description: "gone" } },
      },
    },
  },
};

describe("parseDocumentText", () => {
  it("parses JSON", () => {
    const parsed = parseDocumentText(JSON.stringify(spec));
    expect(parsed.format).toBe("json");
    expect(parsed.value.openapi).toBe("3.1.0");
  });

  it("parses YAML", () => {
    const yaml = "openapi: 3.0.3\ninfo:\n  title: Y\n  version: '1'\npaths: {}\n";
    const parsed = parseDocumentText(yaml);
    expect(parsed.format).toBe("yaml");
    expect((parsed.value.info as Record<string, unknown>).title).toBe("Y");
  });

  it("rejects empty input", () => {
    expect(() => parseDocumentText("   ")).toThrow(SpecParseError);
  });
});

describe("validateOpenApiDocument", () => {
  it("accepts OpenAPI 3.0 and 3.1", () => {
    expect(validateOpenApiDocument({ openapi: "3.0.3", info: {}, paths: {} })).toEqual([]);
    expect(validateOpenApiDocument({ openapi: "3.1.0", info: {}, paths: {} })).toEqual([]);
  });

  it("rejects Swagger 2.0 with a helpful message", () => {
    expect(() => validateOpenApiDocument({ swagger: "2.0", info: {}, paths: {} })).toThrow(/Swagger/i);
  });

  it("rejects non-OpenAPI documents", () => {
    expect(() => validateOpenApiDocument({ swagger: undefined, info: {} })).toThrow(/openapi/i);
    expect(() => validateOpenApiDocument({ openapi: "4.0.0", info: {} })).toThrow(/not supported/i);
  });

  it("warns when paths are missing", () => {
    const warnings = validateOpenApiDocument({ openapi: "3.1.0", info: {} });
    expect(warnings.join(" ")).toMatch(/paths/i);
  });
});

describe("analyzeOpenApi", () => {
  it("turns operations into MCP tool candidates", async () => {
    const analysis = await analyzeOpenApi({ specText: JSON.stringify(spec) });

    expect(analysis.kind).toBe("openapi");
    expect(analysis.title).toBe("Test Catalog");
    expect(analysis.baseUrl).toBe("https://api.example.com/v1");
    expect(analysis.operations).toHaveLength(4);

    const names = analysis.operations.map((operation) => operation.tool.name);
    expect(names).toEqual(
      expect.arrayContaining(["list_products", "create_product", "get_product", "delete_product"]),
    );

    const list = analysis.operations.find((operation) => operation.tool.name === "list_products")!;
    expect(list.method).toBe("GET");
    expect(list.path).toBe("/products");
    expect(list.tool.source).toBe("api");
    expect(list.tool.inputSchema.type).toBe("object");
    expect(list.tool.http?.parameters.map((parameter) => parameter.name)).toEqual(["limit", "page"]);
    expect(list.tool.http?.paginated).toBe(true);
    expect(list.destructive).toBe(false);

    const get = analysis.operations.find((operation) => operation.tool.name === "get_product")!;
    expect(get.tool.inputSchema.required).toContain("id");
    expect(get.tool.http?.path).toBe("/products/{id}");

    const remove = analysis.operations.find((operation) => operation.tool.name === "delete_product")!;
    expect(remove.destructive).toBe(true);
    expect(remove.tool.destructive).toBe(true);
  });

  it("flattens request bodies into input properties", async () => {
    const analysis = await analyzeOpenApi({ specText: JSON.stringify(spec) });
    const create = analysis.operations.find((operation) => operation.tool.name === "create_product")!;
    expect(create.bodyMode).not.toBe("none");
    expect(create.tool.inputSchema.properties).toHaveProperty("name");
    expect(create.tool.inputSchema.required).toContain("name");
  });

  it("detects API key auth", async () => {
    const analysis = await analyzeOpenApi({
      specText: JSON.stringify({
        ...spec,
        security: [{ apiKey: [] }],
      }),
    });
    expect(analysis.suggestedAuth).toMatchObject({ type: "apiKey", headerName: "X-API-Key" });
    expect(analysis.securitySchemes.some((scheme) => scheme.name === "bearerAuth")).toBe(true);
  });

  it("reports HTML documentation honestly instead of inventing endpoints", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<html><body><h1>Docs</h1><p>No spec here.</p></body></html>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const analysis = await analyzeApiSource({
        url: `http://127.0.0.1:${port}/docs`,
        allowPrivate: true,
      });
      expect(analysis.kind).toBe("api");
      expect(analysis.operations).toHaveLength(0);
      expect(analysis.warnings.length).toBeGreaterThan(0);
      expect(analysis.baseUrl).toBe(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("createManualHttpTool", () => {
  it("builds a validated tool definition for a hand-written endpoint", () => {
    const tool = createManualHttpTool({
      name: "ping",
      description: "Pings the service.",
      method: "GET",
      path: "/ping",
      baseUrl: "https://api.example.com",
      takenNames: new Set<string>(),
    });
    expect(tool.source).toBe("api");
    expect(tool.name).toBe("ping");
    expect(tool.http?.method).toBe("GET");
    expect(tool.http?.path).toBe("/ping");
  });
});
