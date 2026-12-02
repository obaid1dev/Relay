import {
  emptyInputSchema,
  isDestructiveMethod,
  sanitizeToolName,
  uniqueName,
  type ApiAnalysis,
  type AuthType,
  type HttpMethod,
  type HttpParameter,
  type HttpToolConfig,
  type JsonSchema,
  type OperationSummary,
  type SecurityScheme,
  type ToolDefinition,
} from "@relay/shared";
import {
  dereference,
  loadOpenApi,
  SpecParseError,
  validateOpenApiDocument,
  type DocumentContext,
  type JsonObject,
} from "./document.js";

type Obj = Record<string, any>;

const HTTP_METHOD_KEYS = ["get", "post", "put", "patch", "delete"] as const;
const PAGINATION_PARAMS = new Set(["page", "offset", "cursor", "limit", "per_page", "page_size", "pageSize"]);

export interface AnalyzeOptions {
  specText?: string;
  url?: string;
  baseUrl?: string;
  allowPrivate?: boolean;
}

function asObject(value: unknown): Obj | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Obj) : undefined;
}

function schemaFrom(value: unknown): JsonSchema {
  const obj = asObject(value);
  if (!obj) return {};
  return obj as JsonSchema;
}

function safeKey(raw: string, taken: Set<string>): string {
  let base = raw
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  if (!base) base = "value";
  if (/^[0-9]/.test(base)) base = `p_${base}`;
  let key = base;
  let i = 2;
  while (taken.has(key)) key = `${base}_${i++}`;
  taken.add(key);
  return key;
}

function resolveServerUrl(server: Obj | undefined, sourceUrl?: string): string | undefined {
  if (!server || typeof server.url !== "string") return undefined;
  let url = server.url;
  const variables = asObject(server.variables) ?? {};
  url = url.replace(/\{([^}]+)\}/g, (match, name) => {
    const variable = asObject(variables[name]);
    return typeof variable?.default === "string" || typeof variable?.default === "number"
      ? String(variable.default)
      : match;
  });
  if (sourceUrl && !/^https?:\/\//i.test(url)) {
    try {
      url = new URL(url, sourceUrl).toString();
    } catch {
      return url;
    }
  }
  return url.replace(/\/+$/, "");
}

function findSecurityScheme(document: JsonObject, name: string): Obj | undefined {
  const schemes = asObject(asObject(document.components)?.securitySchemes);
  return asObject(schemes?.[name]);
}

function describeAuth(schemes: SecurityScheme[]): ApiAnalysis["suggestedAuth"] {
  for (const scheme of schemes) {
    const type = scheme.type.toLowerCase();
    if (type === "apikey" && scheme.in === "header") {
      return {
        type: "apiKey",
        headerName: scheme.headerName ?? scheme.name,
        securitySchemeName: scheme.name,
      };
    }
    if (type === "http" && scheme.scheme?.toLowerCase() === "bearer") {
      return { type: "bearer", scheme: "Bearer", securitySchemeName: scheme.name };
    }
    if (type === "http" && scheme.scheme?.toLowerCase() === "basic") {
      return { type: "basic", scheme: "Basic", securitySchemeName: scheme.name };
    }
  }
  return undefined;
}

function looksDestructive(method: string, operationId: string, summary: string, path: string): boolean {
  if (method === "DELETE") return true;
  const haystack = `${operationId} ${summary} ${path}`.toLowerCase();
  return /\b(delete|remove|destroy|revoke|deactivate|purchase|checkout|payment|publish|unpublish|send|transfer|archive|terminate)\b/.test(
    haystack,
  );
}

function collectParameters(rawParameters: unknown, context: DocumentContext): { parameters: Obj[]; warnings: string[] } {
  const result: Obj[] = [];
  const warnings: string[] = [];
  if (!Array.isArray(rawParameters)) return { parameters: result, warnings };
  for (const raw of rawParameters) {
    const param = asObject(raw);
    if (!param) continue;
    if (param.in === "cookie") {
      warnings.push(`Cookie parameter "${param.name}" was skipped. Configure it as a custom header instead.`);
      continue;
    }
    if (!["path", "query", "header"].includes(String(param.in))) {
      warnings.push(`Parameter "${param.name}" has an unsupported location and was skipped.`);
      continue;
    }
    result.push(param);
  }
  return { parameters: result, warnings };
}

function intoHttpParameter(param: Obj, takenKeys: Set<string>): HttpParameter | undefined {
  const name = typeof param.name === "string" ? param.name : undefined;
  if (!name) return undefined;
  if (param.in === "header" && /^(authorization|x-api-key|api-key|x-auth-token)$/i.test(name)) {
    return undefined;
  }
  const inputKey = safeKey(name, takenKeys);
  return {
    name,
    inputKey,
    in: param.in as "path" | "query" | "header",
    required: param.in === "path" ? true : Boolean(param.required),
    description: typeof param.description === "string" ? param.description : undefined,
    schema: schemaFrom(param.schema),
  };
}

function chooseBody(operation: Obj): {
  schema?: JsonSchema;
  contentType?: string;
  required: boolean;
  warnings: string[];
  unsupported: boolean;
} {
  const requestBody = asObject(operation.requestBody);
  if (!requestBody) return { required: false, warnings: [], unsupported: false };
  const content = asObject(requestBody.content) ?? {};
  const preferred = ["application/json", "application/x-www-form-urlencoded", "text/plain"];
  const contentType = preferred.find((type) => content[type]);
  if (!contentType) {
    const available = Object.keys(content);
    return {
      required: Boolean(requestBody.required),
      warnings: [
        available.length
          ? `Request body content type "${available[0]}" is not supported. The tool accepts a JSON body instead.`
          : "The request body has no declared content type. The tool accepts a JSON body.",
      ],
      unsupported: true,
      schema: { type: "object", additionalProperties: true },
    };
  }
  const media = asObject(content[contentType]);
  const schema = schemaFrom(media?.schema);
  const resolvedSchema = Object.keys(schema).length ? schema : { type: "object", additionalProperties: true };
  return {
    schema: resolvedSchema,
    contentType,
    required: Boolean(requestBody.required),
    warnings: [],
    unsupported: false,
  };
}

function operationToTool(
  operation: Obj,
  method: HttpMethod,
  path: string,
  baseUrl: string | undefined,
  takenToolNames: Set<string>,
  context: DocumentContext,
): { operation: OperationSummary; warnings: string[] } {
  const warnings: string[] = [];
  const operationId = typeof operation.operationId === "string" ? operation.operationId : undefined;
  const summary = typeof operation.summary === "string" ? operation.summary : undefined;
  const description = typeof operation.description === "string" ? operation.description : undefined;
  const tags = Array.isArray(operation.tags) ? operation.tags.filter((t): t is string => typeof t === "string") : [];

  const pathItem = asObject(asObject(context.root.paths)?.[path]) ?? {};
  const pathParams = collectParameters(pathItem.parameters, context);
  const operationParams = collectParameters(operation.parameters, context);
  warnings.push(...pathParams.warnings, ...operationParams.warnings);

  const merged = new Map<string, Obj>();
  for (const param of [...pathParams.parameters, ...operationParams.parameters]) {
    const key = `${param.in}:${param.name}`;
    merged.set(key, param);
  }

  // Infer undeclared path parameters so a request can still be built.
  const declared = new Set([...merged.values()].filter((p) => p.in === "path").map((p) => p.name));
  for (const match of path.matchAll(/\{([^}]+)\}/g)) {
    if (!declared.has(match[1])) {
      merged.set(`path:${match[1]}`, {
        name: match[1],
        in: "path",
        required: true,
        description: "Inferred from the path template.",
        schema: { type: "string" },
      });
      warnings.push(`Path parameter "${match[1]}" is not declared in the specification; it was inferred.`);
    }
  }

  const takenKeys = new Set<string>();
  const parameters: HttpParameter[] = [];
  for (const param of merged.values()) {
    const normalized = intoHttpParameter(param, takenKeys);
    if (normalized) parameters.push(normalized);
    else if (param.in === "header") {
      warnings.push(`Authentication header "${param.name}" is managed by Relay's auth settings, not as a tool input.`);
    }
  }

  const body = chooseBody(operation);
  warnings.push(...body.warnings);

  let bodyMode: HttpToolConfig["bodyMode"] = "none";
  let bodySchema: JsonSchema | undefined;
  let bodyPropertyMap: Record<string, string> | undefined;
  let bodyRequiredKeys: string[] | undefined;
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];

  for (const parameter of parameters) {
    const key = parameter.inputKey ?? parameter.name;
    properties[key] = {
      ...parameter.schema,
      description:
        parameter.description ??
        (parameter.schema.description as string | undefined) ??
        `${parameter.in} parameter ${parameter.name}`,
    };
    if (parameter.required) required.push(key);
  }

  if (body.schema) {
    bodySchema = body.schema;
    const bodyProps = asObject(body.schema.properties);
    const bodyRequired = Array.isArray(body.schema.required) ? body.schema.required.filter((v) => typeof v === "string") : [];
    if (bodyProps && Object.keys(bodyProps).length > 0 && body.schema.type !== "array") {
      const bodyKeys = Object.keys(bodyProps);
      const collisions = bodyKeys.filter((key) => properties[key] !== undefined);
      if (collisions.length === 0 && bodyKeys.length <= 40) {
        bodyMode = "flattened";
        bodyPropertyMap = {};
        bodyRequiredKeys = [];
        for (const originalKey of bodyKeys) {
          const key = safeKey(originalKey, takenKeys);
          bodyPropertyMap[key] = originalKey;
          properties[key] = schemaFrom(bodyProps[originalKey]);
          if (bodyRequired.includes(originalKey)) {
            required.push(key);
            bodyRequiredKeys.push(key);
          }
        }
      } else {
        bodyMode = "nested";
        properties.body = body.schema;
        if (collisions.length) {
          warnings.push(
            `Request body fields collided with parameter names (${collisions.join(", ")}), so the body is exposed as a nested "body" object.`,
          );
        }
        if (body.required) required.push("body");
      }
    } else {
      bodyMode = "nested";
      properties.body = body.schema;
      if (body.required) required.push("body");
    }
  }

  const fallbackName = operationId ?? `${method.toLowerCase()}_${path.replace(/[{}]/g, "")}`;
  const toolName = uniqueName(fallbackName, takenToolNames);
  const destructive = looksDestructive(method, operationId ?? "", summary ?? "", path);
  const destructiveReason =
    method === "DELETE"
      ? "This operation uses HTTP DELETE."
      : destructive
        ? "Relay flagged this operation because its name or description suggests a destructive or external side effect."
        : undefined;

  const inputSchema: JsonSchema = {
    type: "object",
    properties,
    required: [...new Set(required)],
  };

  const http: HttpToolConfig = {
    method,
    path,
    baseUrl,
    parameters,
    bodyMode,
    bodySchema,
    bodyRequired: body.required,
    bodyContentType: body.contentType,
    bodyPropertyMap,
    bodyRequiredKeys,
    destructive,
    paginated: parameters.some((p) => p.in === "query" && PAGINATION_PARAMS.has(p.name)),
  };

  const descriptionParts = [
    summary || `${method} ${path}`,
    description,
    `Sends a real ${method} request to ${path}.`,
    destructiveReason,
  ].filter(Boolean);

  const tool: ToolDefinition = {
    id: `${method.toLowerCase()}-${path.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "root"}-${toolName}`,
    name: toolName,
    title: summary ?? operationId ?? `${method} ${path}`,
    description: descriptionParts.join(" ").slice(0, 2000),
    source: "api",
    inputSchema,
    http,
    enabled: true,
    destructive,
    destructiveAcknowledged: false,
  };

  const operationSummary: OperationSummary = {
    id: tool.id,
    method,
    path,
    operationId,
    summary,
    description,
    tags,
    deprecated: Boolean(operation.deprecated),
    parameters,
    requestBodySchema: bodySchema,
    bodyMode,
    destructive,
    tool,
  };

  return { operation: operationSummary, warnings };
}

export async function analyzeOpenApi(input: AnalyzeOptions): Promise<ApiAnalysis> {
  const parsed = await loadOpenApi({
    text: input.specText,
    url: input.url,
    allowPrivate: input.allowPrivate,
  });
  const warnings = validateOpenApiDocument(parsed.document);
  const context: DocumentContext = {
    root: parsed.document,
    sourceUrl: parsed.sourceUrl,
    allowPrivate: input.allowPrivate,
    externalDocs: new Map(),
  };
  const resolved = (await dereference(parsed.document, context)) as JsonObject;
  const document: JsonObject = resolved;
  const info = asObject(document.info) ?? {};
  const serversRaw = Array.isArray(document.servers) ? document.servers : [];
  const servers = serversRaw
    .map((server) => resolveServerUrl(asObject(server), parsed.sourceUrl))
    .filter((url): url is string => Boolean(url));
  const baseUrl = input.baseUrl?.replace(/\/+$/, "") || servers[0];

  const securitySchemes: SecurityScheme[] = [];
  const components = asObject(document.components);
  const schemesObj = asObject(components?.securitySchemes) ?? {};
  for (const [name, raw] of Object.entries(schemesObj)) {
    const scheme = asObject(raw);
    if (!scheme) continue;
    securitySchemes.push({
      name,
      type: typeof scheme.type === "string" ? scheme.type : "unknown",
      in: typeof scheme.in === "string" ? scheme.in : undefined,
      headerName: typeof scheme.name === "string" ? scheme.name : undefined,
      scheme: typeof scheme.scheme === "string" ? scheme.scheme : undefined,
      description: typeof scheme.description === "string" ? scheme.description : undefined,
    });
  }

  const takenToolNames = new Set<string>();
  const operations: OperationSummary[] = [];
  const paths = asObject(document.paths) ?? {};
  for (const [path, rawPathItem] of Object.entries(paths)) {
    if (path.startsWith("x-")) continue;
    const pathItem = asObject(rawPathItem);
    if (!pathItem) continue;
    for (const methodKey of HTTP_METHOD_KEYS) {
      const operation = asObject(pathItem[methodKey]);
      if (!operation) continue;
      const method = methodKey.toUpperCase() as HttpMethod;
      const converted = operationToTool(operation, method, path, baseUrl, takenToolNames, {
        ...context,
        root: document,
      });
      operations.push(converted.operation);
      warnings.push(...converted.warnings);
      if (operation.deprecated) {
        warnings.push(`"${method} ${path}" is marked deprecated in the specification.`);
      }
    }
  }

  if (!baseUrl) {
    warnings.push(
      "The specification does not declare a server URL. Set an API base URL before generating the server.",
    );
  }
  if (operations.length === 0) {
    warnings.push("No HTTP operations were found in this specification.");
  }

  const preferredSchemes = new Set(
    (Array.isArray(document.security) ? document.security : []).flatMap((entry) =>
      Object.keys(asObject(entry) ?? {}),
    ),
  );
  const orderedSchemes = [...securitySchemes].sort(
    (a, b) => Number(preferredSchemes.has(b.name)) - Number(preferredSchemes.has(a.name)),
  );

  return {
    kind: "openapi",
    title: typeof info.title === "string" ? info.title : "Untitled API",
    description: typeof info.description === "string" ? info.description : undefined,
    version: typeof info.version === "string" ? info.version : undefined,
    baseUrl,
    servers,
    securitySchemes,
    operations,
    warnings: [...new Set(warnings)],
    documentTitle: typeof info.title === "string" ? info.title : undefined,
    suggestedAuth: describeAuth(orderedSchemes),
  };
}

function looksLikeOpenApi(value: JsonObject): boolean {
  return typeof value.openapi === "string" && Boolean(value.paths || value.components);
}

/**
 * Handles the "API documentation" source. If the provided URL returns an
 * OpenAPI document it is analyzed. Otherwise Relay returns an honest empty
 * analysis with a base URL so the user can define endpoints by hand.
 */
export async function analyzeApiSource(input: {
  url?: string;
  baseUrl?: string;
  specText?: string;
  allowPrivate?: boolean;
}): Promise<ApiAnalysis> {
  if (input.specText?.trim()) {
    return analyzeOpenApi({ ...input, url: undefined });
  }
  if (!input.url) {
    throw new SpecParseError("Enter an API documentation URL or an API base URL.");
  }

  const { fetchTextSafe } = await import("./ssrf.js");
  let fetched: { text: string; finalUrl: string; contentType: string } | undefined;
  try {
    fetched = await fetchTextSafe(input.url, { allowPrivate: input.allowPrivate });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The URL could not be fetched.";
    let fallbackBase = input.baseUrl;
    if (!fallbackBase) {
      try {
        fallbackBase = new URL(input.url).origin;
      } catch {
        fallbackBase = undefined;
      }
    }
    return {
      kind: "api",
      title: guessTitle(input.url),
      baseUrl: fallbackBase?.replace(/\/+$/, ""),
      servers: fallbackBase ? [fallbackBase] : [],
      securitySchemes: [],
      operations: [],
      warnings: [
        `Relay could not read an OpenAPI document from that URL: ${message}`,
        "You can still create tools manually: give each tool an HTTP method and path.",
      ],
    };
  }

  try {
    const parsed = await import("./document.js").then((m) => m.parseDocumentText(fetched!.text, "document"));
    if (looksLikeOpenApi(parsed.value)) {
      return analyzeOpenApi({ specText: fetched.text, url: fetched.finalUrl, allowPrivate: input.allowPrivate });
    }
  } catch {
    // Not JSON or YAML — treat it as documentation we cannot parse without AI.
  }

  const baseUrl = input.baseUrl?.replace(/\/+$/, "") || new URL(fetched.finalUrl).origin;
  return {
    kind: "api",
    title: guessTitle(baseUrl),
    baseUrl,
    servers: [baseUrl],
    securitySchemes: [],
    operations: [],
    warnings: [
      fetched.contentType.includes("text/html")
        ? "That URL returned an HTML documentation page. Relay does not guess endpoints from prose without a specification."
        : "That URL did not return an OpenAPI document.",
      "Add endpoints manually below, or import an OpenAPI document for automatic discovery.",
    ],
  };
}

function guessTitle(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host.split(".")[0].replace(/^\w/, (c) => c.toUpperCase()) + " API";
  } catch {
    return "Custom API";
  }
}

export function createManualHttpTool(input: {
  name: string;
  method: HttpMethod;
  path: string;
  description?: string;
  baseUrl?: string;
  takenNames: Set<string>;
  parameters?: HttpParameter[];
  bodySchema?: JsonSchema;
  destructive?: boolean;
}): ToolDefinition {
  const toolName = uniqueName(input.name, input.takenNames);
  const parameters = input.parameters ?? [];
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  const takenKeys = new Set<string>();
  for (const parameter of parameters) {
    const key = parameter.inputKey ?? safeKey(parameter.name, takenKeys);
    properties[key] = parameter.schema;
    if (parameter.required) required.push(key);
  }
  const bodyMode: HttpToolConfig["bodyMode"] = input.bodySchema ? "nested" : "none";
  if (input.bodySchema) {
    properties.body = input.bodySchema;
    required.push("body");
  }
  const destructive = input.destructive ?? looksDestructive(input.method, toolName, input.description ?? "", input.path);
  return {
    id: `manual-${Date.now()}-${toolName}`,
    name: toolName,
    title: input.name,
    description: input.description || `${input.method} ${input.path}`,
    source: "api",
    inputSchema: { type: "object", properties, required },
    http: {
      method: input.method,
      path: input.path,
      baseUrl: input.baseUrl,
      parameters,
      bodyMode,
      bodySchema: input.bodySchema,
      bodyRequired: Boolean(input.bodySchema),
      bodyContentType: "application/json",
      destructive,
      paginated: parameters.some((p) => p.in === "query" && PAGINATION_PARAMS.has(p.name)),
    },
    enabled: true,
    destructive,
    destructiveAcknowledged: !destructive,
  };
}

export { sanitizeToolName, isDestructiveMethod, emptyInputSchema };
