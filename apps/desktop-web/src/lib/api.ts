import type {
  ActivityEvent,
  ApiAnalysis,
  AppSettings,
  BrowserAccountCheck,
  BrowserSession,
  BrowserStatus,
  BrowserTab,
  ClientDetection,
  Job,
  RelayProject,
  ServerLogLine,
  ToolDefinition,
  ToolTestResult,
  WebsiteInspection,
} from "@relay/shared";

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(message: string, code = "request_failed", status = 500, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  if (init.body && !headers["content-type"]) headers["content-type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      "Relay's local backend is not reachable. Start it with npm run dev and try again.",
      "backend_unreachable",
      0,
    );
  }
  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json") ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const error = (payload as { error?: { message?: string; code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(
      error?.message || `The request failed with HTTP ${response.status}.`,
      error?.code || "request_failed",
      response.status,
      error?.details,
    );
  }
  return payload as T;
}

export interface BootstrapResponse {
  settings: AppSettings;
  stats: {
    totalProjects: number;
    runningProjects: number;
    totalTools: number;
    enabledTools: number;
    toolCalls: number;
    successfulCalls: number;
    recentActivity: ActivityEvent[];
  };
  projects: RelayProject[];
  sessions: BrowserSession[];
  system: SystemInfo;
}

export interface SystemInfo {
  version: string;
  node: string;
  platform: string;
  arch: string;
  relayHome: string;
  database: string;
  projectsDirectory: string;
  profilesDirectory: string;
}

export interface StatsResponse {
  stats: {
    totalProjects: number;
    runningProjects: number;
    totalTools: number;
    toolCalls: number;
    successfulCalls: number;
    recentActivity: ActivityEvent[];
  };
}

export interface ProjectDetailResponse {
  project: RelayProject;
}

export interface GenerateResponse {
  job: Job;
  projectId: string;
}

export interface JobResponse {
  job: Job;
}

export interface ConnectInfo {
  entryPath: string;
  projectPath: string;
  slug: string;
  config: string;
  claudeCode: string;
  clients: ClientDetection[];
  note?: string;
}

export interface SecretInfo {
  secrets: Array<{ name: string; updatedAt: string }>;
  auth: {
    type: string;
    headerName?: string;
    scheme?: string;
    secretConfigured?: boolean;
  };
}

export interface GenerateProjectInput {
  name: string;
  description: string;
  sourceType: "website" | "api" | "openapi";
  sourceUrl?: string;
  config: {
    auth: {
      type: "none" | "bearer" | "apiKey" | "basic" | "custom" | "browser";
      headerName?: string;
      scheme?: string;
      queryParam?: string;
    };
    baseUrl?: string;
    timeoutMs?: number;
    browserSessionId?: string;
    browserSessionName?: string;
    sourceDocumentUrl?: string;
    pagination?: boolean;
  };
  tools: ToolDefinition[];
  authValue?: string;
  headersJson?: string;
  installDependencies?: boolean;
}

export interface ActivityResponse {
  events: ActivityEvent[];
  total: number;
}

export const api = {
  bootstrap: () => request<BootstrapResponse>("/bootstrap"),
  stats: () => request<StatsResponse>("/stats"),
  systemInfo: () => request<SystemInfo>("/system/info"),

  projects: {
    list: () => request<{ projects: RelayProject[] }>("/projects"),
    get: (id: string) => request<ProjectDetailResponse>(`/projects/${id}`),
    generate: (input: GenerateProjectInput) =>
      request<GenerateResponse>("/projects/generate", { method: "POST", body: JSON.stringify(input) }),
    update: (
      id: string,
      patch: Partial<{
        name: string;
        description: string;
        config: GenerateProjectInput["config"];
        tools: ToolDefinition[];
        authValue: string;
        headersJson: string;
        regenerate: boolean;
      }>,
    ) => request<{ project: RelayProject; jobId?: string }>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    remove: (id: string, removeFiles = true) =>
      request<{ ok: boolean }>(`/projects/${id}?removeFiles=${removeFiles}`, { method: "DELETE" }),
    start: (id: string) => request<{ status: string; warnings?: string[] }>(`/projects/${id}/start`, { method: "POST" }),
    stop: (id: string) => request<{ status: string }>(`/projects/${id}/stop`, { method: "POST" }),
    restart: (id: string) => request<{ status: string; warnings?: string[] }>(`/projects/${id}/restart`, { method: "POST" }),
    install: (id: string) => request<{ job: Job }>(`/projects/${id}/install`, { method: "POST" }),
    rebuild: (id: string) => request<{ job: Job }>(`/projects/${id}/rebuild`, { method: "POST" }),
    test: (id: string, toolName: string, args: Record<string, unknown>) =>
      request<{ result: ToolTestResult; project: RelayProject }>(`/projects/${id}/test`, {
        method: "POST",
        body: JSON.stringify({ toolName, arguments: args }),
      }),
    connect: (id: string) => request<ConnectInfo>(`/projects/${id}/connect`),
    addClaudeDesktop: (id: string, includeCredentials: boolean) =>
      request<{ configPath: string; backupPath: string }>(`/projects/${id}/connect/claude-desktop`, {
        method: "POST",
        body: JSON.stringify({ confirm: true, includeCredentials }),
      }),
    logs: (id: string, limit = 300) => request<{ logs: ServerLogLine[] }>(`/projects/${id}/logs?limit=${limit}`),
    openFolder: (id: string) => request<{ ok: boolean }>(`/projects/${id}/open-folder`, { method: "POST" }),
    exportUrl: (id: string) => `/api/projects/${id}/export`,
    secrets: (id: string) => request<SecretInfo>(`/projects/${id}/secrets`),
    setAuth: (
      id: string,
      body: { type: string; headerName?: string; value?: string; headersJson?: string },
    ) => request<{ project: RelayProject }>(`/projects/${id}/auth`, { method: "PUT", body: JSON.stringify(body) }),
  },

  analyze: {
    openapi: (input: { text?: string; url?: string; baseUrl?: string; fileName?: string }) =>
      request<{ job: Job }>("/analyze/openapi", { method: "POST", body: JSON.stringify(input) }),
    api: (input: { url?: string; baseUrl?: string }) =>
      request<{ job: Job }>("/analyze/api", { method: "POST", body: JSON.stringify(input) }),
    website: (input: { sessionId: string; url: string }) =>
      request<{ job: Job }>("/analyze/website", { method: "POST", body: JSON.stringify(input) }),
  },

  sessions: {
    list: () => request<{ sessions: BrowserSession[] }>("/sessions"),
    status: () => request<{ status: BrowserStatus }>("/browser/status"),
    create: (name: string) =>
      request<{ session: BrowserSession }>("/sessions", { method: "POST", body: JSON.stringify({ name }) }),
    rename: (id: string, name: string) =>
      request<{ session: BrowserSession }>(`/sessions/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
    open: (id: string) =>
      request<{ status: string; currentUrl?: string; tabs: BrowserTab[]; session: BrowserSession }>(
        `/sessions/${id}/open`,
        { method: "POST" },
      ),
    close: (id: string) => request<{ status: string; closed: boolean }>(`/sessions/${id}/close`, { method: "POST" }),
    navigate: (id: string, url: string) =>
      request<{ url: string; title: string }>(`/sessions/${id}/navigate`, {
        method: "POST",
        body: JSON.stringify({ url }),
      }),
    tabs: (id: string) => request<{ tabs: BrowserTab[] }>(`/sessions/${id}/tabs`),
    openTab: (id: string, url?: string) =>
      request<{ tab: BrowserTab; tabs: BrowserTab[]; session: BrowserSession }>(`/sessions/${id}/tabs`, {
        method: "POST",
        body: JSON.stringify({ url: url?.trim() || undefined }),
      }),
    activateTab: (id: string, tabId: string) =>
      request<{ tabs: BrowserTab[]; session: BrowserSession }>(`/sessions/${id}/tabs/${tabId}/activate`, {
        method: "POST",
      }),
    closeTab: (id: string, tabId: string) =>
      request<{ tabs: BrowserTab[]; session: BrowserSession }>(`/sessions/${id}/tabs/${tabId}`, {
        method: "DELETE",
      }),
    connectAccount: (id: string, provider: "google" = "google") =>
      request<{ provider: "google"; tab: BrowserTab; tabs: BrowserTab[]; session: BrowserSession; manual: boolean }>(
        `/sessions/${id}/connect-account`,
        { method: "POST", body: JSON.stringify({ provider }) },
      ),
    checkAccount: (id: string) => request<{ check: BrowserAccountCheck }>(`/sessions/${id}/check-account`, { method: "POST" }),
    remove: (id: string, opts: { force?: boolean; deleteFiles?: boolean } = {}) =>
      request<{ ok: boolean }>(
        `/sessions/${id}?force=${opts.force ? "true" : "false"}&deleteFiles=${opts.deleteFiles === false ? "false" : "true"}`,
        { method: "DELETE" },
      ),
    startRecording: (id: string) =>
      request<{ recording: boolean }>(`/sessions/${id}/record/start`, { method: "POST" }),
    stopRecording: (id: string) =>
      request<{ recording: boolean; interactions: unknown[] }>(`/sessions/${id}/record/stop`, { method: "POST" }),
    recording: (id: string) =>
      request<{ recording: boolean; interactions: import("@relay/shared").RecordedInteraction[] }>(
        `/sessions/${id}/record`,
      ),
    clearRecording: (id: string) => request<{ ok: boolean }>(`/sessions/${id}/record`, { method: "DELETE" }),
  },

  activity: (params: {
    search?: string;
    type?: string;
    status?: string;
    projectId?: string;
    limit?: number;
    offset?: number;
  }) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") search.set(key, String(value));
    }
    return request<ActivityResponse>(`/activity?${search.toString()}`);
  },

  jobs: {
    get: (id: string) => request<JobResponse>(`/jobs/${id}`),
  },

  settings: {
    get: () => request<{ settings: AppSettings }>("/settings"),
    update: (patch: Partial<AppSettings>) =>
      request<{ settings: AppSettings }>("/settings", { method: "PATCH", body: JSON.stringify(patch) }),
    clearSessions: () =>
      request<{ ok: boolean }>("/settings/clear-sessions", {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      }),
    clearProjects: () =>
      request<{ ok: boolean; removed: number }>("/settings/clear-projects", {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      }),
    reset: () =>
      request<{ ok: boolean }>("/settings/reset", { method: "POST", body: JSON.stringify({ confirm: true }) }),
  },

  clients: () => request<{ clients: ClientDetection[] }>("/clients"),
  sampleOpenApi: () =>
    request<{ spec: Record<string, unknown>; name: string }>("/sample/openapi"),
  openDataFolder: () => request<{ ok: boolean }>("/system/open-data-folder", { method: "POST" }),
  clearActivity: () =>
    request<{ ok: boolean }>("/system/clear-activity", { method: "POST", body: JSON.stringify({ confirm: true }) }),
};

export type { ApiAnalysis, WebsiteInspection };
