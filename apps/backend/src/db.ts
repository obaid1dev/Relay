import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  ActivityEvent,
  ActivityType,
  AppSettings,
  BrowserSession,
  ProjectConfig,
  ProjectStatus,
  RelayProject,
  ServerLogLine,
  ToolDefinition,
} from "@relay/shared";
import { paths } from "./config.js";
import { decryptSecret, encryptSecret } from "./crypto.js";

let db: DatabaseSync | undefined;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  projectDirectory: paths.projects,
  defaultTimeoutMs: 45000,
  installOnGenerate: true,
  launchBrowserVisible: true,
  browserChannel: "chromium",
  autoStartOnLaunch: false,
  allowPrivateNetworkSpecs: false,
  onboardingComplete: false,
};

export function getDb(): DatabaseSync {
  if (!db) {
    db = new DatabaseSync(paths.database);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    migrate(db);
  }
  return db;
}

function migrate(connection: DatabaseSync): void {
  connection.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL,
      source_url TEXT,
      status TEXT NOT NULL DEFAULT 'ready',
      transport TEXT NOT NULL DEFAULT 'stdio',
      project_path TEXT NOT NULL,
      entry_path TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      tools_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_tested_at TEXT,
      last_test_status TEXT
    );
    CREATE TABLE IF NOT EXISTS browser_sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      profile_path TEXT NOT NULL,
      current_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT,
      project_id TEXT,
      meta_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id);
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS secrets (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      name TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      tag TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, name)
    );
    CREATE TABLE IF NOT EXISTS server_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      stream TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_logs_project ON server_logs(project_id, id DESC);
  `);
  connection.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', '1')").run();
  // Runtime state does not survive a Relay restart.
  connection.prepare("UPDATE projects SET status = 'ready' WHERE status = 'running'").run();
}

interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  source_type: RelayProject["sourceType"];
  source_url: string | null;
  status: ProjectStatus;
  transport: "stdio";
  project_path: string;
  entry_path: string;
  config_json: string;
  tools_json: string;
  created_at: string;
  updated_at: string;
  last_tested_at: string | null;
  last_test_status: "success" | "error" | null;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToProject(row: ProjectRow): RelayProject {
  const tools = parseJson<ToolDefinition[]>(row.tools_json, []);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    sourceType: row.source_type,
    sourceUrl: row.source_url ?? undefined,
    status: row.status,
    transport: row.transport,
    projectPath: row.project_path,
    entryPath: row.entry_path,
    config: parseJson<ProjectConfig>(row.config_json, { auth: { type: "none" } }),
    tools,
    toolCount: tools.length,
    enabledToolCount: tools.filter((tool) => tool.enabled).length,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastTestedAt: row.last_tested_at ?? undefined,
    lastTestStatus: row.last_test_status ?? undefined,
  };
}

export function listProjects(): RelayProject[] {
  const rows = getDb()
    .prepare("SELECT * FROM projects ORDER BY updated_at DESC")
    .all() as unknown as ProjectRow[];
  return rows.map(rowToProject);
}

export function getProject(id: string): RelayProject | undefined {
  const row = getDb().prepare("SELECT * FROM projects WHERE id = ?").get(id) as unknown as ProjectRow | undefined;
  return row ? rowToProject(row) : undefined;
}

export function findProjectBySlug(slug: string): RelayProject | undefined {
  const row = getDb().prepare("SELECT * FROM projects WHERE slug = ?").get(slug) as unknown as ProjectRow | undefined;
  return row ? rowToProject(row) : undefined;
}

export function insertProject(project: RelayProject): RelayProject {
  getDb()
    .prepare(
      `INSERT INTO projects (id, name, slug, description, source_type, source_url, status, transport, project_path, entry_path, config_json, tools_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      project.id,
      project.name,
      project.slug,
      project.description,
      project.sourceType,
      project.sourceUrl ?? null,
      project.status,
      project.transport,
      project.projectPath,
      project.entryPath,
      JSON.stringify(project.config),
      JSON.stringify(project.tools),
      project.createdAt,
      project.updatedAt,
    );
  return project;
}

export function updateProject(
  id: string,
  patch: Partial<{
    name: string;
    description: string;
    status: ProjectStatus;
    config: ProjectConfig;
    tools: ToolDefinition[];
    projectPath: string;
    entryPath: string;
    lastTestedAt: string | null;
    lastTestStatus: "success" | "error" | null;
  }>,
): RelayProject | undefined {
  const current = getProject(id);
  if (!current) return undefined;
  const next = {
    name: patch.name ?? current.name,
    description: patch.description ?? current.description,
    status: patch.status ?? current.status,
    config: patch.config ?? current.config,
    tools: patch.tools ?? current.tools,
    projectPath: patch.projectPath ?? current.projectPath,
    entryPath: patch.entryPath ?? current.entryPath,
    lastTestedAt: patch.lastTestedAt === undefined ? current.lastTestedAt : patch.lastTestedAt,
    lastTestStatus: patch.lastTestStatus === undefined ? current.lastTestStatus : patch.lastTestStatus,
    updatedAt: new Date().toISOString(),
  };
  getDb()
    .prepare(
      `UPDATE projects SET name = ?, description = ?, status = ?, config_json = ?, tools_json = ?, project_path = ?, entry_path = ?, updated_at = ?, last_tested_at = ?, last_test_status = ? WHERE id = ?`,
    )
    .run(
      next.name,
      next.description,
      next.status,
      JSON.stringify(next.config),
      JSON.stringify(next.tools),
      next.projectPath,
      next.entryPath,
      next.updatedAt,
      next.lastTestedAt ?? null,
      next.lastTestStatus ?? null,
      id,
    );
  return getProject(id);
}

export function deleteProjectRow(id: string): void {
  const connection = getDb();
  connection.prepare("DELETE FROM projects WHERE id = ?").run(id);
  connection.prepare("DELETE FROM secrets WHERE project_id = ?").run(id);
  connection.prepare("DELETE FROM server_logs WHERE project_id = ?").run(id);
}

export function listSessions(): BrowserSession[] {
  const rows = getDb()
    .prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM projects p WHERE json_extract(p.config_json, '$.browserSessionId') = s.id) AS assigned
       FROM browser_sessions s ORDER BY s.updated_at DESC`,
    )
    .all() as unknown as Array<{
    id: string;
    name: string;
    profile_path: string;
    current_url: string | null;
    created_at: string;
    updated_at: string;
    assigned: number;
  }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: "closed",
    profilePath: row.profile_path,
    currentUrl: row.current_url ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    assignedProjectCount: row.assigned,
  }));
}

export function getSession(id: string): BrowserSession | undefined {
  return listSessions().find((session) => session.id === id);
}

export function insertSession(session: BrowserSession): BrowserSession {
  getDb()
    .prepare(
      "INSERT INTO browser_sessions (id, name, profile_path, current_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      session.id,
      session.name,
      session.profilePath,
      session.currentUrl ?? null,
      session.createdAt,
      session.updatedAt,
    );
  return session;
}

export function updateSession(
  id: string,
  patch: Partial<{ name: string; currentUrl: string | null }>,
): void {
  const current = getDb().prepare("SELECT * FROM browser_sessions WHERE id = ?").get(id) as
    | { name: string; current_url: string | null }
    | undefined;
  if (!current) return;
  getDb()
    .prepare("UPDATE browser_sessions SET name = ?, current_url = ?, updated_at = ? WHERE id = ?")
    .run(patch.name ?? current.name, patch.currentUrl === undefined ? current.current_url : patch.currentUrl, new Date().toISOString(), id);
}

export function deleteSessionRow(id: string): void {
  getDb().prepare("DELETE FROM browser_sessions WHERE id = ?").run(id);
}

export function deleteAllSessionRows(): void {
  getDb().prepare("DELETE FROM browser_sessions").run();
}

export interface ActivityInput {
  type: ActivityType;
  status: ActivityEvent["status"];
  title: string;
  message?: string;
  projectId?: string;
  meta?: Record<string, unknown>;
}

export function addActivity(input: ActivityInput): ActivityEvent {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  getDb()
    .prepare(
      "INSERT INTO activity (id, type, status, title, message, project_id, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      id,
      input.type,
      input.status,
      input.title,
      input.message ?? null,
      input.projectId ?? null,
      input.meta ? JSON.stringify(input.meta) : null,
      createdAt,
    );
  return {
    id,
    type: input.type,
    status: input.status,
    title: input.title,
    message: input.message,
    projectId: input.projectId,
    meta: input.meta,
    createdAt,
  };
}

export function listActivity(filters: {
  search?: string;
  type?: string;
  status?: string;
  projectId?: string;
  limit?: number;
  offset?: number;
}): { events: ActivityEvent[]; total: number } {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters.search) {
    clauses.push("(a.title LIKE ? OR a.message LIKE ?)");
    params.push(`%${filters.search}%`, `%${filters.search}%`);
  }
  if (filters.type) {
    clauses.push("a.type = ?");
    params.push(filters.type);
  }
  if (filters.status) {
    clauses.push("a.status = ?");
    params.push(filters.status);
  }
  if (filters.projectId) {
    clauses.push("a.project_id = ?");
    params.push(filters.projectId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = Math.min(Math.max(Number(filters.limit ?? 100), 1), 500);
  const offset = Math.max(Number(filters.offset ?? 0), 0);

  const totalRow = getDb()
    .prepare(`SELECT COUNT(*) AS count FROM activity a ${where}`)
    .get(...params) as { count: number } | undefined;

  const rows = getDb()
    .prepare(
      `SELECT a.*, p.name AS project_name FROM activity a LEFT JOIN projects p ON p.id = a.project_id
       ${where} ORDER BY a.created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as unknown as Array<{
    id: string;
    type: ActivityType;
    status: ActivityEvent["status"];
    title: string;
    message: string | null;
    project_id: string | null;
    project_name: string | null;
    meta_json: string | null;
    created_at: string;
  }>;

  return {
    total: Number(totalRow?.count ?? 0),
    events: rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      title: row.title,
      message: row.message ?? undefined,
      projectId: row.project_id ?? undefined,
      projectName: row.project_name ?? undefined,
      meta: parseJson<Record<string, unknown> | undefined>(row.meta_json, undefined),
      createdAt: row.created_at,
    })),
  };
}

export function addServerLog(projectId: string, stream: ServerLogLine["stream"], message: string): void {
  const connection = getDb();
  connection
    .prepare("INSERT INTO server_logs (project_id, stream, message, created_at) VALUES (?, ?, ?, ?)")
    .run(projectId, stream, message.slice(0, 8000), new Date().toISOString());
  connection
    .prepare(
      `DELETE FROM server_logs WHERE project_id = ? AND id NOT IN (
        SELECT id FROM server_logs WHERE project_id = ? ORDER BY id DESC LIMIT 800
      )`,
    )
    .run(projectId, projectId);
}

export function getServerLogs(projectId: string, limit = 300): ServerLogLine[] {
  const rows = getDb()
    .prepare("SELECT * FROM server_logs WHERE project_id = ? ORDER BY id DESC LIMIT ?")
    .all(projectId, Math.min(Math.max(limit, 1), 1000)) as unknown as Array<{
    id: number;
    project_id: string;
    stream: ServerLogLine["stream"];
    message: string;
    created_at: string;
  }>;
  return rows.reverse().map((row) => ({
    id: row.id,
    projectId: row.project_id,
    stream: row.stream,
    message: row.message,
    createdAt: row.created_at,
  }));
}

export async function saveSecret(projectId: string, name: string, plaintext: string): Promise<void> {
  const encrypted = await encryptSecret(plaintext);
  const connection = getDb();
  connection
    .prepare(
      `INSERT INTO secrets (id, project_id, name, ciphertext, iv, tag, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id, name) DO UPDATE SET ciphertext = excluded.ciphertext, iv = excluded.iv, tag = excluded.tag, updated_at = excluded.updated_at`,
    )
    .run(randomUUID(), projectId, name, encrypted.ciphertext, encrypted.iv, encrypted.tag, new Date().toISOString());
}

export async function getSecret(projectId: string, name: string): Promise<string | undefined> {
  const row = getDb()
    .prepare("SELECT ciphertext, iv, tag FROM secrets WHERE project_id = ? AND name = ?")
    .get(projectId, name) as { ciphertext: string; iv: string; tag: string } | undefined;
  if (!row) return undefined;
  try {
    return await decryptSecret(row);
  } catch {
    return undefined;
  }
}

export function listSecretStatus(projectId: string): Array<{ name: string; updatedAt: string }> {
  const rows = getDb()
    .prepare("SELECT name, updated_at FROM secrets WHERE project_id = ?")
    .all(projectId) as Array<{ name: string; updated_at: string }>;
  return rows.map((row) => ({ name: row.name, updatedAt: row.updated_at }));
}

export function deleteProjectSecrets(projectId: string): void {
  getDb().prepare("DELETE FROM secrets WHERE project_id = ?").run(projectId);
}

export function deleteSecret(projectId: string, name: string): void {
  getDb().prepare("DELETE FROM secrets WHERE project_id = ? AND name = ?").run(projectId, name);
}

function readSettingsMap(): Map<string, string> {
  const rows = getDb().prepare("SELECT key, value FROM settings").all() as Array<{ key: string; value: string }>;
  return new Map(rows.map((row) => [row.key, row.value]));
}

export function getSettings(): AppSettings {
  const stored = readSettingsMap();
  const result = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof AppSettings>) {
    const raw = stored.get(key);
    if (raw === undefined) continue;
    try {
      (result as Record<string, unknown>)[key] = JSON.parse(raw);
    } catch {
      // ignore invalid stored value and keep the default
    }
  }
  return result;
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const connection = getDb();
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS) || value === undefined) continue;
    connection
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, JSON.stringify(value));
  }
  return getSettings();
}

export function resetSettings(): AppSettings {
  getDb().prepare("DELETE FROM settings").run();
  return getSettings();
}

export function getStats(): {
  totalProjects: number;
  runningProjects: number;
  totalTools: number;
  enabledTools: number;
  toolCalls: number;
  successfulCalls: number;
} {
  const projects = listProjects();
  const toolCalls = getDb()
    .prepare("SELECT COUNT(*) AS count FROM activity WHERE type = 'tool.executed'")
    .get() as { count: number };
  const successfulCalls = getDb()
    .prepare("SELECT COUNT(*) AS count FROM activity WHERE type = 'tool.executed' AND status = 'success'")
    .get() as { count: number };
  return {
    totalProjects: projects.length,
    runningProjects: 0,
    totalTools: projects.reduce((sum, project) => sum + project.toolCount, 0),
    enabledTools: projects.reduce((sum, project) => sum + project.enabledToolCount, 0),
    toolCalls: Number(toolCalls.count),
    successfulCalls: Number(successfulCalls.count),
  };
}

export function clearActivity(): void {
  getDb().prepare("DELETE FROM activity").run();
}

export function clearServerLogs(): void {
  getDb().prepare("DELETE FROM server_logs").run();
}
