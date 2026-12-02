import type {
  ApiAnalysis,
  BrowserStep,
  DiscoveredElement,
  DiscoveredForm,
  ElementLocator,
  HttpParameter,
  JsonSchema,
  OperationSummary,
  ToolDefinition,
  WebsiteInspection,
} from "@relay/shared";
import { isDestructiveMethod, sanitizeToolName, titleFromName, uniqueName } from "@relay/shared";

export type WizardStep = "source" | "connect" | "tools" | "review";

export interface WizardState {
  sourceType: "website" | "api" | "openapi";
  // OpenAPI / API
  specText: string;
  specUrl: string;
  fileName: string;
  analysis?: ApiAnalysis;
  analysisWarnings: string[];
  // Website
  sessionId: string;
  url: string;
  inspection?: WebsiteInspection;
  // Shared
  name: string;
  description: string;
  baseUrl: string;
  authType: "none" | "bearer" | "apiKey" | "basic" | "custom" | "browser";
  authHeaderName: string;
  authValue: string;
  headersJson: string;
  timeoutMs: number;
  installDependencies: boolean;
  tools: ToolDefinition[];
  sourceUrl: string;
}

export const initialWizardState: WizardState = {
  sourceType: "openapi",
  specText: "",
  specUrl: "",
  fileName: "",
  analysisWarnings: [],
  sessionId: "",
  url: "",
  name: "",
  description: "",
  baseUrl: "",
  authType: "none",
  authHeaderName: "",
  authValue: "",
  headersJson: "",
  timeoutMs: 45000,
  installDependencies: true,
  tools: [],
  sourceUrl: "",
};

export function locatorForElement(element: DiscoveredElement): ElementLocator {
  return element.locator;
}

export function schemaFromSteps(steps: BrowserStep[], extra?: JsonSchema): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const step of steps) {
    if (step.useParam && step.paramName) {
      properties[step.paramName] = {
        type: "string",
        description: step.label ?? titleFromName(step.paramName),
      };
      required.push(step.paramName);
    }
  }
  return {
    type: "object",
    properties: { ...properties, ...(extra?.properties ?? {}) },
    required: [...new Set([...required, ...(extra?.required ?? [])])],
    additionalProperties: false,
  };
}

export function toolFromOperation(operation: OperationSummary, taken: Set<string>): ToolDefinition {
  const name = uniqueName(operation.tool.name || operation.operationId || `${operation.method}_${operation.path}`, taken);
  return {
    ...operation.tool,
    name,
    id: `api-${operation.method.toLowerCase()}-${operation.path.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "root"}`,
    enabled: true,
    destructive: operation.destructive || isDestructiveMethod(operation.method),
    destructiveAcknowledged: !(operation.destructive || isDestructiveMethod(operation.method)),
  };
}

export function browserToolForElement(
  element: DiscoveredElement,
  startUrl: string,
  taken: Set<string>,
): ToolDefinition {
  const base = element.kind === "link" ? `open_${element.name}` : element.name;
  const name = uniqueName(base || element.kind, taken);
  const steps: BrowserStep[] = [
    { id: "goto", type: "goto", label: "Open the page", url: startUrl },
    {
      id: "click",
      type: "click",
      label: `Click ${element.name}`,
      locator: locatorForElement(element),
    },
    { id: "settle", type: "wait", value: "900", label: "Wait for the page to update" },
  ];
  return {
    id: `browser-${element.id}`,
    name,
    title: element.name || titleFromName(name),
    description: `Open ${startUrl} and ${element.kind === "link" ? "follow" : "click"} “${element.name}”, then return the visible page content.`,
    source: "browser",
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    browser: {
      startUrl,
      steps,
      resultMode: "text",
      timeoutMs: 45000,
    },
    enabled: true,
  };
}

export function browserToolForForm(
  form: DiscoveredForm,
  submitElement: DiscoveredElement | undefined,
  startUrl: string,
  taken: Set<string>,
): ToolDefinition {
  const name = uniqueName(form.name || "submit_form", taken);
  const steps: BrowserStep[] = [{ id: "goto", type: "goto", label: "Open the page", url: startUrl }];
  const usedParams = new Set<string>();
  for (const field of form.fields) {
    if (field.kind === "checkbox") continue;
    const paramName = uniqueName(field.name || field.placeholder || field.kind, usedParams);
    steps.push({
      id: `fill-${field.id}`,
      type: "fill",
      label: `Fill ${field.name || field.placeholder || field.kind}`,
      locator: field.locator,
      useParam: true,
      paramName,
    });
  }
  if (submitElement) {
    steps.push({
      id: "submit",
      type: "click",
      label: `Click ${submitElement.name}`,
      locator: submitElement.locator,
    });
  }
  steps.push({ id: "settle", type: "wait", value: "1200", label: "Wait for the result" });
  const inputSchema = schemaFromSteps(steps);
  return {
    id: `browser-form-${form.id}`,
    name,
    title: form.name ? titleFromName(form.name) : "Submit form",
    description: `Open ${startUrl}, fill the “${form.name ?? "form"}” with the given inputs${submitElement ? `, click “${submitElement.name}”` : ""}, and return the resulting page content.`,
    source: "browser",
    inputSchema,
    browser: {
      startUrl,
      steps,
      resultMode: "text",
      timeoutMs: 45000,
    },
    enabled: true,
  };
}

export function manualTool(taken: Set<string>): ToolDefinition {
  const name = uniqueName("new_action", taken);
  const startUrl = "";
  return {
    id: `browser-custom-${Date.now()}`,
    name,
    title: "New browser action",
    description: "Describe what this action does, then add the steps it should perform.",
    source: "browser",
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    browser: {
      startUrl,
      steps: [],
      resultMode: "text",
      timeoutMs: 45000,
    },
    enabled: true,
  };
}

export function emptyApiTool(taken: Set<string>, baseUrl: string): ToolDefinition {
  const name = uniqueName("new_endpoint", taken);
  return {
    id: `api-custom-${Date.now()}`,
    name,
    title: "New API endpoint",
    description: "Describe what this endpoint returns.",
    source: "api",
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    http: {
      method: "GET",
      path: "/",
      baseUrl,
      parameters: [],
      bodyMode: "none",
      destructive: false,
    },
    enabled: true,
    destructive: false,
    destructiveAcknowledged: true,
  };
}

export function renameTool(tool: ToolDefinition, name: string, taken: Set<string>): ToolDefinition {
  const cleaned = sanitizeToolName(name);
  if (cleaned === tool.name) return { ...tool, name: cleaned, title: tool.title };
  const finalName = taken.has(cleaned) ? uniqueName(cleaned, taken) : cleaned;
  return { ...tool, name: finalName };
}

export function parametersFromPath(path: string): HttpParameter[] {
  const matches = [...path.matchAll(/\{([^}/]+)\}/g)].map((match) => match[1]);
  return matches.map((name) => ({
    name,
    in: "path" as const,
    required: true,
    schema: { type: "string" },
    description: `Path parameter “${name}”`,
  }));
}

export function rebuildApiSchema(tool: ToolDefinition): ToolDefinition {
  const http = tool.http;
  if (!http) return tool;
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const parameter of http.parameters) {
    const key = parameter.inputKey || parameter.name;
    properties[key] = { ...parameter.schema, description: parameter.description };
    if (parameter.required) required.push(key);
  }
  if (http.bodyMode !== "none" && http.bodySchema) {
    if (http.bodyMode === "nested") {
      properties.body = http.bodySchema;
      if (http.bodyRequired) required.push("body");
    } else {
      for (const [key, schema] of Object.entries(http.bodySchema.properties ?? {})) {
        properties[key] = schema;
        if ((http.bodyRequiredKeys ?? []).includes(key)) required.push(key);
      }
    }
  }
  return {
    ...tool,
    inputSchema: {
      type: "object",
      properties,
      required: [...new Set(required)],
      additionalProperties: false,
    },
  };
}

export async function readSpecFile(file: File): Promise<string> {
  if (file.size > 8_000_000) {
    throw new Error("That file is larger than 8 MB. OpenAPI documents are usually far smaller.");
  }
  const text = await file.text();
  if (!text.trim()) throw new Error("That file is empty.");
  return text;
}

export function suggestProjectName(state: WizardState): string {
  if (state.analysis?.title) return state.analysis.title.slice(0, 60);
  if (state.url) {
    try {
      const url = new URL(state.url);
      return `${url.hostname.replace(/^www\./, "")} MCP`.slice(0, 60);
    } catch {
      return "Website MCP";
    }
  }
  if (state.fileName) {
    return titleFromName(state.fileName.replace(/\.(json|ya?ml)$/i, "")).slice(0, 60);
  }
  return "My MCP server";
}

export function toolSourceMismatch(tool: ToolDefinition, sourceType: WizardState["sourceType"]): boolean {
  return sourceType === "website" ? tool.source !== "browser" : tool.source !== "api";
}

export function derivedBaseUrl(state: WizardState): string {
  if (state.baseUrl.trim()) return state.baseUrl.trim();
  if (state.analysis?.baseUrl) return state.analysis.baseUrl;
  const fromTool = state.tools.find((tool) => tool.http?.baseUrl)?.http?.baseUrl;
  return fromTool ?? "";
}
