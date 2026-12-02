import { z, ZodTypeAny } from "zod";

export type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  default?: unknown;
  format?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  nullable?: boolean;
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  allOf?: JsonSchema[];
  additionalProperties?: boolean | JsonSchema;
  [key: string]: unknown;
};

function literalUnion(values: unknown[]): ZodTypeAny {
  const literals = values
    .filter((value) => value !== undefined)
    .map((value) => z.literal(value as string | number | boolean | null));
  if (!literals.length) return z.unknown();
  if (literals.length === 1) return literals[0];
  return z.union(literals as unknown as [ZodTypeAny, ZodTypeAny, ...ZodTypeAny[]]);
}

/** Converts JSON Schema (as found in OpenAPI) into a Zod validator. */
export function jsonSchemaToZod(schema: JsonSchema | undefined): ZodTypeAny {
  if (!schema || typeof schema !== "object") return z.unknown();

  if (Array.isArray(schema.enum) && schema.enum.length) {
    return withConstraints(literalUnion(schema.enum), schema);
  }

  const alternatives = schema.oneOf ?? schema.anyOf;
  if (Array.isArray(alternatives) && alternatives.length) {
    const validators = alternatives.map((item) => jsonSchemaToZod(item));
    const base = validators.length === 1 ? validators[0] : z.union(validators as unknown as [ZodTypeAny, ZodTypeAny, ...ZodTypeAny[]]);
    return withConstraints(base, schema);
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length) {
    const objects = schema.allOf.filter((item) => item?.type === "object" && item.properties);
    if (objects.length === schema.allOf.length) {
      const merged: JsonSchema = { type: "object", properties: {}, required: [] };
      for (const item of objects) {
        Object.assign(merged.properties!, item.properties);
        merged.required!.push(...(item.required ?? []));
      }
      return withConstraints(jsonSchemaToZod(merged), schema);
    }
    return withConstraints(z.unknown(), schema);
  }

  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  if (types.includes("null") && types.length > 1) {
    const withoutNull = types.filter((type) => type !== "null");
    return jsonSchemaToZod({ ...schema, type: withoutNull, nullable: false }).nullable();
  }
  if (types.includes("null") && types.length === 1) return z.null();

  const primary = types[0];
  let validator: ZodTypeAny;

  switch (primary) {
    case "string": {
      let value = z.string();
      if (schema.format === "email") value = value.email();
      else if (schema.format === "uri" || schema.format === "url") value = value.url();
      else if (schema.format === "uuid") value = value.uuid();
      else if (schema.format === "date-time") value = value.datetime({ offset: true });
      else if (schema.format === "date") value = value.regex(/^\d{4}-\d{2}-\d{2}$/);
      if (typeof schema.minLength === "number") value = value.min(schema.minLength);
      if (typeof schema.maxLength === "number") value = value.max(schema.maxLength);
      if (typeof schema.pattern === "string") {
        try {
          value = value.regex(new RegExp(schema.pattern));
        } catch {
          // Leave the pattern unenforced if it is not valid JavaScript.
        }
      }
      validator = value;
      break;
    }
    case "integer":
    case "number": {
      let value = z.number();
      if (primary === "integer") value = value.int();
      if (typeof schema.minimum === "number") value = value.min(schema.minimum);
      if (typeof schema.maximum === "number") value = value.max(schema.maximum);
      validator = value;
      break;
    }
    case "boolean":
      validator = z.boolean();
      break;
    case "array": {
      const items = schema.items ? jsonSchemaToZod(schema.items) : z.unknown();
      validator = z.array(items);
      break;
    }
    case "object": {
      const properties = schema.properties ?? {};
      const required = new Set(schema.required ?? []);
      const shape: Record<string, ZodTypeAny> = {};
      for (const [key, property] of Object.entries(properties)) {
        const zodValue = jsonSchemaToZod(property);
        shape[key] = required.has(key) ? zodValue : zodValue.optional();
      }
      validator = z.object(shape).passthrough();
      if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        validator = z.record(jsonSchemaToZod(schema.additionalProperties));
      }
      break;
    }
    default:
      validator = z.unknown();
  }

  if (schema.nullable) validator = validator.nullable();
  if (schema.default !== undefined) validator = validator.default(schema.default as never);
  return withConstraints(validator, schema);
}

function withConstraints(validator: ZodTypeAny, schema: JsonSchema): ZodTypeAny {
  if (schema.description) {
    try {
      return validator.describe(schema.description);
    } catch {
      return validator;
    }
  }
  return validator;
}
