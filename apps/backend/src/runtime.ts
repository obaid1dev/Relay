import type { AppSettings, RelayProject } from "@relay/shared";
import { AppError } from "./errors.js";
import { getSecret, getSession, getSettings } from "./db.js";

export interface RuntimeEnvResult {
  env: Record<string, string>;
  warnings: string[];
}

/**
 * Builds the environment injected into a generated server process. Secrets
 * only ever live in this object, never in generated source or API responses.
 */
export async function buildRuntimeEnv(
  project: RelayProject,
  settings: AppSettings,
): Promise<RuntimeEnvResult> {
  const env: Record<string, string> = {};
  const warnings: string[] = [];

  env.RELAY_TIMEOUT_MS = String(project.config.timeoutMs ?? settings.defaultTimeoutMs);
  if (project.config.baseUrl) env.RELAY_BASE_URL = project.config.baseUrl;

  const auth = project.config.auth;
  if (auth.type === "bearer" || auth.type === "apiKey" || auth.type === "basic") {
    env.RELAY_AUTH_TYPE = auth.type;
    if (auth.headerName) env.RELAY_AUTH_HEADER = auth.headerName;
    const secret = await getSecret(project.id, "auth");
    if (secret) env.RELAY_AUTH_VALUE = secret;
    else warnings.push("Authentication is configured but no credential is stored. Add it in project settings.");
  } else if (auth.type === "custom") {
    env.RELAY_AUTH_TYPE = "custom";
    const headers = await getSecret(project.id, "headers");
    if (headers) env.RELAY_HEADERS_JSON = headers;
    else warnings.push("Custom headers are configured but no header value is stored. Add one in project settings.");
  }

  if (project.sourceType === "website") {
    if (!project.config.browserSessionId) {
      throw new AppError(
        "This website project has no browser session. Assign one in project settings.",
        409,
        "session_missing",
      );
    }
    const session = getSession(project.config.browserSessionId);
    if (!session) {
      throw new AppError(
        "The browser session assigned to this project no longer exists. Create or assign another session.",
        409,
        "session_missing",
      );
    }
    env.RELAY_BROWSER_PROFILE = session.profilePath;
    env.RELAY_BROWSER_CHANNEL = settings.browserChannel;
    env.RELAY_BROWSER_HEADLESS = settings.launchBrowserVisible ? "false" : "true";
  }

  return { env, warnings };
}

export interface ConnectionEnv {
  env: Record<string, string>;
  placeholders: Record<string, string>;
}

/**
 * Environment for a client configuration. Placeholders are shown by default so
 * copying a snippet never silently leaks a stored credential.
 */
export async function buildConnectionEnv(
  project: RelayProject,
  includeSecrets: boolean,
): Promise<ConnectionEnv> {
  const env: Record<string, string> = {};
  const placeholders: Record<string, string> = {};
  const auth = project.config.auth;

  if (project.config.baseUrl) env.RELAY_BASE_URL = project.config.baseUrl;

  if (auth.type === "bearer" || auth.type === "apiKey" || auth.type === "basic") {
    const secret = includeSecrets ? await getSecret(project.id, "auth") : undefined;
    env.RELAY_AUTH_TYPE = auth.type;
    if (auth.headerName) env.RELAY_AUTH_HEADER = auth.headerName;
    env.RELAY_AUTH_VALUE = secret ?? "";
    placeholders.RELAY_AUTH_VALUE = "<YOUR_CREDENTIAL>";
  } else if (auth.type === "custom") {
    const headers = includeSecrets ? await getSecret(project.id, "headers") : undefined;
    env.RELAY_AUTH_TYPE = "custom";
    env.RELAY_HEADERS_JSON = headers ?? "";
    placeholders.RELAY_HEADERS_JSON = '{"X-Custom-Header":"<YOUR_VALUE>"}';
  }

  if (project.sourceType === "website" && project.config.browserSessionId) {
    const session = getSession(project.config.browserSessionId);
    if (session) {
      const settings = getSettings();
      env.RELAY_BROWSER_PROFILE = session.profilePath;
      env.RELAY_BROWSER_CHANNEL = settings.browserChannel;
      env.RELAY_BROWSER_HEADLESS = settings.launchBrowserVisible ? "false" : "true";
    }
  }

  for (const [key, value] of Object.entries(env)) {
    if (!value && placeholders[key]) env[key] = placeholders[key];
  }
  return { env, placeholders };
}
