export type SourceType = "website" | "api" | "openapi";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Transport = "stdio";
export type ToolSource = "api" | "browser";
export type ProjectStatus = "draft" | "installing" | "ready" | "running" | "stopped" | "error";

export interface JsonSchema {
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
  example?: unknown;
  [key: string]: unknown;
}

export interface HttpParameter {
  name: string;
  /** Safe key used in the MCP tool input schema. */
  inputKey?: string;
  in: "path" | "query" | "header";
  required: boolean;
  description?: string;
  schema: JsonSchema;
}

export interface HttpToolConfig {
  method: HttpMethod;
  path: string;
  baseUrl?: string;
  parameters: HttpParameter[];
  bodyMode: "none" | "flattened" | "nested";
  bodySchema?: JsonSchema;
  bodyRequired?: boolean;
  /** Maps flattened body input keys back to their original JSON property names. */
  bodyPropertyMap?: Record<string, string>;
  bodyRequiredKeys?: string[];
  bodyContentType?: string;
  destructive: boolean;
  paginated?: boolean;
}

export type LocatorStrategy = "role" | "label" | "placeholder" | "text" | "testid" | "css";

export interface ElementLocator {
  by: LocatorStrategy;
  value: string;
  role?: string;
  exact?: boolean;
  nth?: number;
}

export type BrowserStepType =
  | "goto"
  | "click"
  | "fill"
  | "press"
  | "select"
  | "waitForText"
  | "assertText"
  | "wait";

export interface BrowserStep {
  id: string;
  type: BrowserStepType;
  label?: string;
  locator?: ElementLocator;
  /** Static value, or the name of a tool input parameter when `useParam` is set. */
  value?: string;
  useParam?: boolean;
  paramName?: string;
  url?: string;
  timeoutMs?: number;
}

export interface BrowserToolConfig {
  startUrl: string;
  steps: BrowserStep[];
  resultMode: "text" | "screenshot" | "url";
  timeoutMs?: number;
  sessionName?: string;
}

export interface ToolDefinition {
  id: string;
  name: string;
  title?: string;
  description: string;
  source: ToolSource;
  inputSchema: JsonSchema;
  http?: HttpToolConfig;
  browser?: BrowserToolConfig;
  enabled: boolean;
  destructive?: boolean;
  destructiveAcknowledged?: boolean;
}

export interface DiscoveredField {
  id: string;
  kind: "input" | "textarea" | "select" | "checkbox";
  name: string;
  placeholder?: string;
  type?: string;
  required?: boolean;
  locator: ElementLocator;
}

export interface DiscoveredElement {
  id: string;
  kind: "button" | "link" | "input" | "textarea" | "select" | "checkbox" | "other";
  tag: string;
  role?: string;
  name: string;
  placeholder?: string;
  type?: string;
  href?: string;
  disabled?: boolean;
  locator: ElementLocator;
}

export interface DiscoveredForm {
  id: string;
  name?: string;
  action?: string;
  method?: string;
  fields: DiscoveredField[];
}

export interface WebsiteInspection {
  url: string;
  title: string;
  description?: string;
  textExcerpt: string;
  elements: DiscoveredElement[];
  forms: DiscoveredForm[];
  capturedAt: string;
  screenshotBase64?: string;
}

export interface RecordedInteraction {
  id: string;
  action: "click" | "focus";
  kind: DiscoveredElement["kind"];
  name: string;
  locator: ElementLocator;
  href?: string;
  at: string;
}

export interface SecurityScheme {
  name: string;
  type: string;
  in?: string;
  /** For apiKey schemes, the header or query parameter that carries the key. */
  headerName?: string;
  scheme?: string;
  description?: string;
}

export interface OperationSummary {
  id: string;
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary?: string;
  description?: string;
  tags: string[];
  deprecated: boolean;
  parameters: HttpParameter[];
  requestBodySchema?: JsonSchema;
  bodyMode: HttpToolConfig["bodyMode"];
  destructive: boolean;
  tool: ToolDefinition;
}

export interface ApiAnalysis {
  kind: "openapi" | "api";
  title: string;
  description?: string;
  version?: string;
  baseUrl?: string;
  servers: string[];
  securitySchemes: SecurityScheme[];
  operations: OperationSummary[];
  warnings: string[];
  documentTitle?: string;
  suggestedAuth?: {
    type: AuthType;
    headerName?: string;
    scheme?: string;
    securitySchemeName?: string;
  };
}

export type AuthType = "none" | "bearer" | "apiKey" | "basic" | "custom" | "browser";

export interface AuthConfig {
  type: AuthType;
  headerName?: string;
  scheme?: string;
  queryParam?: string;
  secretConfigured?: boolean;
}

export interface ProjectConfig {
  auth: AuthConfig;
  baseUrl?: string;
  timeoutMs?: number;
  browserSessionId?: string;
  browserSessionName?: string;
  pagination?: boolean;
  sourceDocumentUrl?: string;
}

export interface RelayProject {
  id: string;
  name: string;
  slug: string;
  description: string;
  sourceType: SourceType;
  sourceUrl?: string;
  status: ProjectStatus;
  transport: Transport;
  projectPath: string;
  entryPath: string;
  config: ProjectConfig;
  tools: ToolDefinition[];
  toolCount: number;
  enabledToolCount: number;
  createdAt: string;
  updatedAt: string;
  lastTestedAt?: string;
  lastTestStatus?: "success" | "error";
  lastExitCode?: number | null;
  runStartedAt?: string;
}

export type BrowserChannel = "chrome" | "chromium";

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  active: boolean;
}

export interface BrowserSession {
  id: string;
  name: string;
  status: "open" | "closed";
  profilePath: string;
  currentUrl?: string;
  tabs?: BrowserTab[];
  hasProfileData?: boolean;
  createdAt: string;
  updatedAt: string;
  assignedProjectCount?: number;
}

export interface BrowserAvailability {
  installed: boolean;
  version?: string;
  executablePath?: string;
  detail: string;
}

export interface BrowserStatus {
  channel: BrowserChannel;
  chrome: BrowserAvailability;
  chromium: BrowserAvailability;
  profileRoot: string;
  openSessions: number;
  sessions: Array<{ id: string; name: string; tabs: BrowserTab[] }>;
  warning?: string;
}

export type BrowserAccountState = "signed_in" | "signed_out" | "unknown";

export interface BrowserAccountCheck {
  provider: "google";
  state: BrowserAccountState;
  url: string;
  detail: string;
  checkedAt: string;
}

export type ActivityType =
  | "project.created"
  | "project.deleted"
  | "project.updated"
  | "server.started"
  | "server.stopped"
  | "server.crashed"
  | "tool.executed"
  | "tool.failed"
  | "browser.session"
  | "browser.inspected"
  | "settings.updated"
  | "security.action"
  | "generation"
  | "error";

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  status: "info" | "success" | "warning" | "error";
  title: string;
  message?: string;
  projectId?: string;
  projectName?: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}

export interface ServerLogLine {
  id: number;
  projectId: string;
  stream: "stdout" | "stderr" | "system";
  message: string;
  createdAt: string;
}

export interface ToolTestResult {
  ok: boolean;
  toolName: string;
  durationMs: number;
  content?: unknown;
  error?: string;
  details?: string;
  stderrTail?: string;
  testedAt: string;
}

export interface JobStep {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "error" | "skipped";
  detail?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface Job {
  id: string;
  type: "analysis" | "generation" | "browser";
  title: string;
  status: "queued" | "running" | "succeeded" | "failed";
  steps: JobStep[];
  result?: unknown;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  theme: "dark" | "light" | "system";
  projectDirectory: string;
  defaultTimeoutMs: number;
  installOnGenerate: boolean;
  launchBrowserVisible: boolean;
  browserChannel: BrowserChannel;
  autoStartOnLaunch: boolean;
  allowPrivateNetworkSpecs: boolean;
  onboardingComplete: boolean;
}

export interface Stats {
  totalProjects: number;
  runningProjects: number;
  totalTools: number;
  toolCalls: number;
  recentActivity: ActivityEvent[];
}

export interface ClientDetection {
  id: "claude-desktop" | "claude-code" | "generic";
  name: string;
  detected: boolean;
  detail?: string;
  configPath?: string;
}

export const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function sanitizeToolName(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || "tool";
}

export function uniqueName(base: string, taken: Set<string>): string {
  let candidate = sanitizeToolName(base);
  let i = 2;
  while (taken.has(candidate)) {
    candidate = `${sanitizeToolName(base).slice(0, 60)}_${i++}`;
  }
  taken.add(candidate);
  return candidate;
}

export function titleFromName(name: string): string {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function isDestructiveMethod(method: string): boolean {
  return method.toUpperCase() === "DELETE";
}

export function emptyInputSchema(): JsonSchema {
  return { type: "object", properties: {}, required: [] };
}
