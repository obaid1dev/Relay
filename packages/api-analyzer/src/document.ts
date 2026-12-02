import YAML from "yaml";
import { fetchTextSafe } from "./ssrf.js";

export type JsonObject = Record<string, unknown>;

export class SpecParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpecParseError";
  }
}

export interface ParsedDocument {
  document: JsonObject;
  sourceUrl?: string;
  format: "json" | "yaml";
}

export function parseDocumentText(text: string, label = "specification"): { value: JsonObject; format: "json" | "yaml" } {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    throw new SpecParseError(`The ${label} is empty.`);
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const value = JSON.parse(trimmed);
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new SpecParseError(`The ${label} must be a JSON object.`);
      }
      return { value: value as JsonObject, format: "json" };
    } catch (error) {
      if (error instanceof SpecParseError) throw error;
      throw new SpecParseError(
        `The ${label} is not valid JSON. ${error instanceof Error ? error.message : ""}`.trim(),
      );
    }
  }
  try {
    const value = YAML.parse(trimmed, { maxAliasCount: 100 });
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new SpecParseError(`The ${label} must be a YAML mapping at the top level.`);
    }
    return { value: value as JsonObject, format: "yaml" };
  } catch (error) {
    if (error instanceof SpecParseError) throw error;
    throw new SpecParseError(
      `The ${label} is not valid YAML. ${error instanceof Error ? error.message : ""}`.trim(),
    );
  }
}

export function validateOpenApiDocument(document: JsonObject): string[] {
  const warnings: string[] = [];
  const swagger = typeof document.swagger === "string" ? document.swagger : undefined;
  if (swagger) {
    throw new SpecParseError(
      `OpenAPI ${swagger} (Swagger) is not supported. Convert the document to OpenAPI 3.0 or 3.1 first.`,
    );
  }
  const openapi = typeof document.openapi === "string" ? document.openapi : undefined;
  if (!openapi) {
    throw new SpecParseError(
      "This document has no `openapi` version field, so it is not an OpenAPI 3 specification.",
    );
  }
  if (!/^3\.(0|1)(\.|$)/.test(openapi)) {
    throw new SpecParseError(`OpenAPI ${openapi} is not supported. Use OpenAPI 3.0.x or 3.1.x.`);
  }
  if (!document.info || typeof document.info !== "object") {
    throw new SpecParseError("The document is missing the required `info` object.");
  }
  if (!document.paths || typeof document.paths !== "object") {
    warnings.push("The document has no `paths` object, so there are no endpoints to import.");
  }
  return warnings;
}

export interface DocumentContext {
  root: JsonObject;
  sourceUrl?: string;
  allowPrivate?: boolean;
  externalDocs: Map<string, JsonObject>;
}

function getPointer(document: unknown, pointer: string): unknown {
  if (!pointer || pointer === "#") return document;
  const raw = pointer.startsWith("#") ? pointer.slice(1) : pointer;
  if (!raw.startsWith("/")) return undefined;
  const parts = raw
    .slice(1)
    .split("/")
    .map((part) => decodeURIComponent(part.replace(/~1/g, "/").replace(/~0/g, "~")));
  let current: unknown = document;
  for (const part of parts) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as JsonObject)[part];
    if (current === undefined) return undefined;
  }
  return current;
}

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const MAX_REF_DEPTH = 20;

/**
 * Resolves local and safe remote `$ref` pointers. Circular references are
 * replaced with an open object schema instead of recursing forever.
 */
export async function dereference(
  value: unknown,
  context: DocumentContext,
  refStack: string[] = [],
  depth = 0,
): Promise<unknown> {
  if (depth > MAX_REF_DEPTH) {
    return { type: "object", additionalProperties: true, description: "Reference depth limit reached." };
  }
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const item of value) result.push(await dereference(item, context, refStack, depth + 1));
    return result;
  }
  if (!isObject(value)) return value;

  if (typeof value.$ref === "string") {
    const reference = value.$ref;
    const [target, pointerRaw] = reference.includes("#") ? reference.split("#") : [reference, ""];
    const pointer = pointerRaw ? `#${pointerRaw}` : "#";

    let targetDoc = context.root;
    let sourceUrl = context.sourceUrl;

    if (target) {
      let absolute = target;
      try {
        absolute = new URL(target, context.sourceUrl ?? "http://relay.invalid/").toString();
      } catch {
        absolute = target;
      }
      if (!context.externalDocs.has(absolute)) {
        if (!context.sourceUrl && !/^https?:/i.test(absolute)) {
          throw new SpecParseError(`Relative external reference "${reference}" has no document URL to resolve against.`);
        }
        const fetched = await fetchTextSafe(absolute, { allowPrivate: context.allowPrivate });
        const parsed = parseDocumentText(fetched.text, "referenced document");
        context.externalDocs.set(absolute, parsed.value);
      }
      targetDoc = context.externalDocs.get(absolute) as JsonObject;
      sourceUrl = absolute;
    }

    const key = `${target || context.sourceUrl || "root"}${pointer}`;
    if (refStack.includes(key)) {
      return {
        type: "object",
        additionalProperties: true,
        description: `Recursive reference (${reference}) represented as an open object.`,
      };
    }

    const resolved = getPointer(targetDoc, pointer);
    if (resolved === undefined) {
      throw new SpecParseError(`The reference "${reference}" does not exist in the document.`);
    }
    const resolvedValue = await dereference(
      resolved,
      { ...context, root: targetDoc, sourceUrl },
      [...refStack, key],
      depth + 1,
    );
    const siblings = Object.fromEntries(Object.entries(value).filter(([k]) => k !== "$ref"));
    if (resolvedValue && typeof resolvedValue === "object" && Object.keys(siblings).length) {
      return {
        ...(resolvedValue as JsonObject),
        ...((await dereference(siblings, context, refStack, depth + 1)) as JsonObject),
      };
    }
    return resolvedValue;
  }

  const result: JsonObject = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = await dereference(item, context, refStack, depth + 1);
  }
  return result;
}

export async function loadOpenApi(input: {
  text?: string;
  url?: string;
  allowPrivate?: boolean;
}): Promise<ParsedDocument> {
  if (input.text && input.text.trim()) {
    const parsed = parseDocumentText(input.text, "OpenAPI document");
    validateOpenApiDocument(parsed.value);
    return { document: parsed.value, format: parsed.format };
  }
  if (!input.url) {
    throw new SpecParseError("Provide an OpenAPI document URL or paste/upload the document.");
  }
  const fetched = await fetchTextSafe(input.url, { allowPrivate: input.allowPrivate });
  const parsed = parseDocumentText(fetched.text, "OpenAPI document");
  validateOpenApiDocument(parsed.value);
  return { document: parsed.value, sourceUrl: fetched.finalUrl, format: parsed.format };
}

export function getByPointer(document: unknown, pointer: string): unknown {
  return getPointer(document, pointer);
}
