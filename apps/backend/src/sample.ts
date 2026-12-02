import { PORT } from "./config.js";

export const SAMPLE_PROJECT_NAME = "Relay Demo API";

export function sampleOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: "Relay Demo API",
      description:
        "A small local API served by Relay itself. Use it to try the whole flow without connecting an external service.",
      version: "1.0.0",
    },
    servers: [{ url: `http://127.0.0.1:${PORT}/api/demo-api` }],
    tags: [{ name: "catalog" }, { name: "feedback" }],
    paths: {
      "/products": {
        get: {
          operationId: "list_products",
          summary: "List products",
          description: "Returns the demo product catalog. Supports a limit between 1 and 20.",
          tags: ["catalog"],
          parameters: [
            {
              name: "limit",
              in: "query",
              required: false,
              description: "Maximum number of products to return.",
              schema: { type: "integer", minimum: 1, maximum: 20, default: 5 },
            },
            {
              name: "category",
              in: "query",
              required: false,
              description: "Filter by category.",
              schema: { type: "string", enum: ["audio", "desk", "lighting"] },
            },
          ],
          responses: { "200": { description: "A list of products" } },
        },
        post: {
          operationId: "create_product",
          summary: "Create a product",
          description: "Adds a product to the in-memory demo catalog.",
          tags: ["catalog"],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "price"],
                  properties: {
                    name: { type: "string", minLength: 1, maxLength: 80 },
                    price: { type: "number", minimum: 0 },
                    category: { type: "string", enum: ["audio", "desk", "lighting"] },
                    description: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Created" } },
        },
      },
      "/products/{id}": {
        get: {
          operationId: "get_product",
          summary: "Get one product",
          description: "Looks up a product by its numeric ID.",
          tags: ["catalog"],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "integer" },
            },
          ],
          responses: { "200": { description: "A product" }, "404": { description: "Not found" } },
        },
      },
      "/feedback": {
        post: {
          operationId: "send_feedback",
          summary: "Send feedback",
          description: "Records feedback on the demo flow. Change the category to try different responses.",
          tags: ["feedback"],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["message"],
                  properties: {
                    message: { type: "string", minLength: 3, maxLength: 500 },
                    category: { type: "string", enum: ["praise", "issue", "idea"] },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Recorded" } },
        },
      },
      "/products/{id}/archive": {
        delete: {
          operationId: "archive_product",
          summary: "Archive a product",
          description: "Deletes a product from the demo catalog. This is a destructive operation used to demonstrate confirmations.",
          tags: ["catalog"],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Archived" }, "404": { description: "Not found" } },
        },
      },
    },
  };
}
