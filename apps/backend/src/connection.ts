import type { RelayProject } from "@relay/shared";
import { connectionSnippet } from "@relay/mcp-generator";
import { buildConnectionEnv } from "./runtime.js";

export interface ConnectionConfigResult {
  config: string;
  env: Record<string, string>;
}

/**
 * Builds the JSON a user pastes into a client. Credentials stay as
 * placeholders unless the caller explicitly asks to include them.
 */
export async function buildConnectionConfig(
  project: RelayProject,
  includeSecrets = false,
): Promise<ConnectionConfigResult> {
  const { env } = await buildConnectionEnv(project, includeSecrets);
  const parsed = JSON.parse(connectionSnippet(project.slug, project.entryPath)) as {
    mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>;
  };
  if (Object.keys(env).length) {
    parsed.mcpServers[project.slug].env = env;
  }
  return { config: JSON.stringify(parsed, null, 2), env };
}
