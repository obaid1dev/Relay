import type { HttpToolDefinition, Parameter } from "./tools.js";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_LENGTH = 120_000;

export interface HttpToolResult {
  text: string;
  isError: boolean;
}

function readTimeout(): number {
  const parsed = Number(process.env.RELAY_TIMEOUT_MS ?? "45000");
  return Number.isFinite(parsed) && parsed >= 1000 ? Math.min(parsed, 300_000) : 45000;
}

function baseUrlFor(tool: HttpToolDefinition): string {
  const raw = (process.env.RELAY_BASE_URL ?? tool.baseUrl ?? "").trim();
  if (!raw) {
    throw new Error("No API base URL is configured. Set RELAY_BASE_URL or regenerate with a server URL.");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("The configured API base URL is not a valid URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https API base URLs are supported.");
  }
  return raw.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  const type = (process.env.RELAY_AUTH_TYPE ?? "none").toLowerCase();
  const headers: Record<string, string> = {};

  if (type === "bearer") {
    if (process.env.RELAY_AUTH_VALUE) headers["authorization"] = `Bearer ${process.env.RELAY_AUTH_VALUE}`;
  } else if (type === "apiKey" || type === "apikey") {
    const header = process.env.RELAY_AUTH_HEADER || "X-API-Key";
    if (process.env.RELAY_AUTH_VALUE) headers[header] = process.env.RELAY_AUTH_VALUE;
  } else if (type === "basic") {
    if (process.env.RELAY_AUTH_VALUE) {
      headers["authorization"] = `Basic ${Buffer.from(process.env.RELAY_AUTH_VALUE, "utf8").toString("base64")}`;
    }
  } else if (type === "custom") {
    const raw = process.env.RELAY_HEADERS_JSON;
    if (raw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error("RELAY_HEADERS_JSON is not valid JSON.");
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof value !== "string") continue;
          if (/^(host|content-length|connection|transfer-encoding)$/i.test(key)) continue;
          headers[key] = value;
        }
      }
    }
  }

  const token = process.env.RELAY_AUTH_VALUE;
  if (type === "bearer" || type === "apiKey" || type === "basic") {
    if (!token) {
      throw new Error("Authentication is configured but RELAY_AUTH_VALUE is not set. Add the credential in Relay's project settings.");
    }
  }
  return headers;
}

function stringifyValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function applyPath(template: string, parameter: Parameter, value: unknown): string {
  const key = parameter.inputKey ?? parameter.name;
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing required path parameter "${key}".`);
  }
  return template.replace(`{${parameter.name}}`, encodeURIComponent(stringifyValue(value)));
}

function addQuery(url: URL, parameter: Parameter, value: unknown): void {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    for (const item of value) url.searchParams.append(parameter.name, stringifyValue(item));
    return;
  }
  url.searchParams.append(parameter.name, stringifyValue(value));
}

function bodyFromArgs(
  tool: HttpToolDefinition,
  args: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (tool.bodyMode === "none") return undefined;
  if (tool.bodyMode === "nested") {
    const body = args.body;
    if (body === undefined || body === null) return undefined;
    if (typeof body !== "object" || Array.isArray(body)) {
      throw new Error('The "body" input must be a JSON object.');
    }
    return body as Record<string, unknown>;
  }
  const body: Record<string, unknown> = {};
  const map = tool.bodyPropertyMap ?? {};
  for (const [inputKey, originalKey] of Object.entries(map)) {
    if (args[inputKey] !== undefined) body[originalKey] = args[inputKey];
  }
  return body;
}

function sanitizeError(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, "Basic [redacted]")
    .replace(/(api[-_]?key|token|authorization)["'\s:=]+([^\s"',}]+)/gi, "$1=[redacted]")
    .slice(0, 2000);
}

let lastRequestAt = 0;

async function throttle(): Promise<void> {
  const parsed = Number(process.env.RELAY_RATE_LIMIT_RPS ?? "5");
  const rps = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 50) : 5;
  const minInterval = 1000 / rps;
  const wait = Math.max(0, lastRequestAt + minInterval - Date.now());
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
}

export async function executeHttpTool(
  tool: HttpToolDefinition,
  args: Record<string, unknown>,
): Promise<HttpToolResult> {
  const base = baseUrlFor(tool);
  let path = tool.path;

  for (const parameter of tool.parameters) {
    if (parameter.in === "path") {
      path = applyPath(path, parameter, args[parameter.inputKey ?? parameter.name]);
    }
  }

  const url = new URL(base + (path.startsWith("/") ? path : `/${path}`));

  for (const parameter of tool.parameters) {
    if (parameter.in === "query") addQuery(url, parameter, args[parameter.inputKey ?? parameter.name]);
  }

  const headers: Record<string, string> = {
    accept: "application/json, text/plain;q=0.9, */*;q=0.5",
    "user-agent": "Relay-MCP/__VERSION__",
    ...authHeaders(),
  };

  for (const parameter of tool.parameters) {
    if (parameter.in !== "header") continue;
    const value = args[parameter.inputKey ?? parameter.name];
    if (value === undefined || value === null) continue;
    headers[parameter.name.toLowerCase()] = stringifyValue(value);
  }

  let body: string | undefined;
  const bodyObject = bodyFromArgs(tool, args);
  if (bodyObject !== undefined) {
    if (tool.bodyContentType === "application/x-www-form-urlencoded") {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(bodyObject)) {
        if (value === undefined || value === null) continue;
        params.append(key, Array.isArray(value) ? value.join(",") : stringifyValue(value));
      }
      body = params.toString();
      headers["content-type"] = "application/x-www-form-urlencoded";
    } else if (tool.bodyContentType === "text/plain") {
      const onlyValue = Object.values(bodyObject)[0];
      body = typeof onlyValue === "string" ? onlyValue : JSON.stringify(bodyObject);
      headers["content-type"] = "text/plain";
    } else {
      body = JSON.stringify(bodyObject);
      headers["content-type"] = "application/json";
    }
  }

  const timeout = readTimeout();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    await throttle();
    let response = await fetch(url, {
      method: tool.method,
      headers,
      body: tool.method === "GET" ? undefined : body,
      signal: controller.signal,
      redirect: "follow",
    });

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "0");
      const wait = Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 5000) : 1000;
      await new Promise((resolve) => setTimeout(resolve, Math.max(wait, 500)));
      response = await fetch(url, {
        method: tool.method,
        headers,
        body: tool.method === "GET" ? undefined : body,
        signal: controller.signal,
        redirect: "follow",
      });
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_RESPONSE_BYTES) {
      return {
        text: `HTTP ${response.status} ${response.statusText}\n\nThe response was larger than 2 MB and was not returned.`,
        isError: !response.ok,
      };
    }

    const raw = Buffer.from(arrayBuffer).toString("utf8");
    const contentType = response.headers.get("content-type") ?? "";
    let display = raw;
    if (contentType.includes("json") || /^\s*[[{]/.test(raw)) {
      try {
        display = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        display = raw;
      }
    }
    if (display.length > MAX_TEXT_LENGTH) {
      display = `${display.slice(0, MAX_TEXT_LENGTH)}\n\n[Response truncated by Relay at ${MAX_TEXT_LENGTH} characters.]`;
    }

    const header = `HTTP ${response.status} ${response.statusText} — ${tool.method} ${url.pathname}${url.search}`;
    return {
      text: `${header}\n\n${display}`,
      isError: !response.ok,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`The request timed out after ${timeout}ms.`);
    }
    throw new Error(sanitizeError(error instanceof Error ? error.message : "The request failed."));
  } finally {
    clearTimeout(timer);
  }
}
