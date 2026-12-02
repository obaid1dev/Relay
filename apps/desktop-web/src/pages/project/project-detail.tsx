import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Blocks,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  Globe,
  Hammer,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ScrollText,
  Settings2,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import type { DiscoveredElement, RelayProject, ToolDefinition } from "@relay/shared";
import { api, ApiError, type ConnectInfo } from "../../lib/api";
import { queryKeys, useClients, useProject, useSessions } from "../../hooks/use-app-data";
import { useJob } from "../../hooks/use-job";
import { useToast } from "../../hooks/use-toast";
import { cn, copyText, formatDate, formatClock, timeAgo } from "../../lib/utils";
import { Badge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Divider, Notice, PageHeader } from "../../components/ui/card";
import { EmptyState, Skeleton, Spinner } from "../../components/ui/empty-state";
import { Field, Switch } from "../../components/ui/field";
import { Input, Select, Textarea } from "../../components/ui/input";
import { Tabs } from "../../components/ui/tabs";
import { Dialog, ConfirmDialog } from "../../components/ui/dialog";
import { CodeBlock, CopyButton } from "../../components/ui/code-block";
import { MethodBadge, SourceIcon, SourceLabel } from "../../components/domain-bits";
import { JobProgress } from "../../components/job-progress";
import { ActivityList } from "../../components/activity-list";
import { EndpointEditor } from "../../components/endpoint-editor";
import { ActionEditor } from "../../components/action-editor";
import { browserToolForForm, emptyApiTool, manualTool, parametersFromPath, rebuildApiSchema, schemaFromSteps } from "../create/wizard-types";
import { ToolTester } from "./tool-tester";

type TabValue = "overview" | "tools" | "test" | "logs" | "settings" | "connect";

const tabValues: TabValue[] = ["overview", "tools", "test", "logs", "settings", "connect"];

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useProject(id);
  const project = data?.project;

  const rawTab = searchParams.get("tab") as TabValue | null;
  const tab: TabValue = rawTab && tabValues.includes(rawTab) ? rawTab : "overview";

  const [maintenanceJobId, setMaintenanceJobId] = useState<string | null>(null);
  const appliedJob = useRef<string | null>(null);
  const { data: jobData } = useJob(maintenanceJobId);
  const job = jobData?.job;

  useEffect(() => {
    if (!job || (job.status !== "succeeded" && job.status !== "failed")) return;
    if (appliedJob.current === job.id) return;
    appliedJob.current = job.id;
    void queryClient.invalidateQueries({ queryKey: queryKeys.project(id ?? "none") });
    void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    if (job.status === "succeeded") toast.success("Project updated", job.title);
    else toast.error("Operation failed", job.error);
  }, [job, id, queryClient, toast]);

  const [startError, setStartError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const lifecycle = useMutation({
    mutationFn: (action: "start" | "stop" | "restart") => api.projects[action](id!),
    onSuccess: (result) => {
      setStartError(null);
      toast.success(result.status === "running" ? "Server running" : "Server stopped", project?.name);
      const warnings = "warnings" in result ? (result as { warnings?: string[] }).warnings : undefined;
      if (warnings?.length) {
        toast.warning("Started with warnings", warnings.join(" "));
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(id ?? "none") });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    },
    onError: (mutationError: unknown) => {
      const message = mutationError instanceof ApiError ? mutationError.message : "The server action failed.";
      setStartError(message);
      toast.error("Server action failed", message);
    },
  });

  const install = useMutation({
    mutationFn: () => api.projects.install(id!),
    onSuccess: ({ job: started }) => {
      setMaintenanceJobId(started.id);
      queryClient.setQueryData(["job", started.id], { job: started });
      setStartError(null);
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not start the build", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const remove = useMutation({
    mutationFn: () => api.projects.remove(id!, true),
    onSuccess: () => {
      toast.success("Server deleted", "Files and registration were removed.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      navigate("/mcps");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not delete", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.project(id ?? "none") });
    void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
  };

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <EmptyState
        icon={<CircleAlert size={18} />}
        title="That MCP server could not be loaded"
        description={error instanceof Error ? error.message : "It may have been deleted."}
        actions={
          <Link to="/mcps">
            <Button variant="secondary">Back to My MCPs</Button>
          </Link>
        }
      />
    );
  }

  const running = project.status === "running";
  const busy = lifecycle.isPending;

  return (
    <div className="page-enter space-y-5">
      <div>
        <Link to="/mcps" className="inline-flex items-center gap-1 text-[11.5px] text-faint transition-colors hover:text-muted">
          <ArrowLeft size={11} /> All MCP servers
        </Link>
      </div>

      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">
              <SourceIcon source={project.sourceType} size={10} />
              <SourceLabel source={project.sourceType} />
            </Badge>
            <StatusBadge status={project.status} />
            {project.lastTestStatus ? (
              <Badge tone={project.lastTestStatus === "success" ? "success" : "danger"} dot>
                last test {project.lastTestStatus}
              </Badge>
            ) : null}
          </div>
        }
        title={project.name}
        description={project.description || "No description yet."}
        actions={
          <>
            {running ? (
              <Button variant="danger" onClick={() => lifecycle.mutate("stop")} loading={busy} icon={<Square size={12} />}>
                Stop
              </Button>
            ) : (
              <Button variant="primary" onClick={() => lifecycle.mutate("start")} loading={busy} icon={<Play size={13} />}>
                Start server
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => lifecycle.mutate("restart")}
              disabled={busy}
              icon={<RefreshCw size={13} />}
            >
              Restart
            </Button>
            <Button
              variant="secondary"
              onClick={() => install.mutate()}
              loading={install.isPending}
              icon={<Hammer size={13} />}
              title="Run npm install and build"
            >
              Build
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open project folder"
              title="Open project folder"
              onClick={() =>
                api.projects
                  .openFolder(project.id)
                  .catch((openError: unknown) =>
                    toast.error("Could not open the folder", openError instanceof ApiError ? openError.message : undefined),
                  )
              }
            >
              <FolderOpen size={15} />
            </Button>
            <a href={api.projects.exportUrl(project.id)} download>
              <Button variant="ghost" size="icon" aria-label="Export project as zip" title="Export as ZIP">
                <Download size={15} />
              </Button>
            </a>
          </>
        }
      />

      {startError ? (
        <Notice
          tone="danger"
          title="The server did not start"
          icon={<AlertTriangle size={14} />}
          actions={
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => install.mutate()} loading={install.isPending}>
                Install & build
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSearchParams({ tab: "logs" })}>
                Logs
              </Button>
            </div>
          }
        >
          {startError}
        </Notice>
      ) : null}

      {maintenanceJobId ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Project maintenance"
            actions={
              <Button size="sm" variant="ghost" onClick={() => setMaintenanceJobId(null)}>
                Dismiss
              </Button>
            }
          />
          <div className="p-4 sm:p-5">
            <JobProgress job={job} />
          </div>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={(value) => setSearchParams(value === "overview" ? {} : { tab: value })}
          items={[
            { value: "overview", label: "Overview" },
            { value: "tools", label: "Tools", count: project.toolCount },
            { value: "test", label: "Test" },
            { value: "logs", label: "Logs" },
            { value: "settings", label: "Settings" },
            { value: "connect", label: "Connect" },
          ]}
        />
        <span className="font-mono text-[10.5px] text-faint">{project.slug}</span>
      </div>

      {tab === "overview" ? (
        <OverviewTab project={project} onTab={(value) => setSearchParams(value === "overview" ? {} : { tab: value })} />
      ) : null}
      {tab === "tools" ? <ToolsTab project={project} onJob={setMaintenanceJobId} /> : null}
      {tab === "test" ? <ToolTestTab project={project} /> : null}
      {tab === "logs" ? <LogsTab project={project} /> : null}
      {tab === "settings" ? (
        <SettingsTab
          project={project}
          onJob={setMaintenanceJobId}
          onDelete={() => setDeleteOpen(true)}
          onRefresh={refresh}
        />
      ) : null}
      {tab === "connect" ? <ConnectTab project={project} /> : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setDeleteConfirm("");
        }}
        onConfirm={() => remove.mutate()}
        title={`Delete ${project.name}?`}
        confirmLabel="Delete server and files"
        destructive
        loading={remove.isPending}
        typedConfirmation={project.slug}
        confirmationValue={deleteConfirm}
        onConfirmationChange={setDeleteConfirm}
        description={
          <>
            This stops any running process, removes the registration, and deletes the project folder at{" "}
            <span className="break-all font-mono text-[11px] text-muted">{project.projectPath}</span>. This cannot be undone.
          </>
        }
      />
    </div>
  );
}

/* -------------------------------- Overview -------------------------------- */

function OverviewTab({ project, onTab }: { project: RelayProject; onTab: (tab: TabValue) => void }) {
  const { data: activityData } = useQuery({
    queryKey: ["activity", "project", project.id],
    queryFn: () => api.activity({ projectId: project.id, limit: 8 }),
    refetchInterval: 10_000,
  });

  const enabled = project.tools.filter((tool) => tool.enabled);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader
            title="Server"
            description="Everything the generated project contains."
            actions={
              <Button size="sm" variant="secondary" onClick={() => onTab("connect")} icon={<Blocks size={12} />}>
                Connect
              </Button>
            }
          />
          <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2 sm:p-5">
            <Detail label="Transport">
              <span className="inline-flex items-center gap-1.5">
                <Terminal size={11} className="text-faint" /> stdio
              </span>
            </Detail>
            <Detail label="Entry point">
              <span className="break-all font-mono text-[10.5px]">{project.entryPath}</span>
            </Detail>
            <Detail label="Project folder">
              <span className="break-all font-mono text-[10.5px]">{project.projectPath}</span>
            </Detail>
            <Detail label="Base URL">
              <span className="break-all font-mono text-[10.5px]">
                {project.config.baseUrl ?? (project.sourceType === "website" ? project.sourceUrl ?? "—" : "—")}
              </span>
            </Detail>
            <Detail label="Created">{formatDate(project.createdAt)}</Detail>
            <Detail label="Last tested">
              {project.lastTestedAt ? (
                <span className="inline-flex items-center gap-1.5">
                  {formatDate(project.lastTestedAt)}
                  <Badge tone={project.lastTestStatus === "success" ? "success" : "danger"}>{project.lastTestStatus}</Badge>
                </span>
              ) : (
                "Not yet"
              )}
            </Detail>
            <Detail label="Authentication">
              {project.sourceType === "website" ? "Browser profile" : project.config.auth.type}
              {project.config.auth.secretConfigured ? " · credential stored" : ""}
            </Detail>
            <Detail label="Timeout">{project.config.timeoutMs ?? 45000} ms</Detail>
          </dl>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Tools"
            description={`${enabled.length} of ${project.tools.length} enabled.`}
            actions={
              <Button size="sm" variant="ghost" onClick={() => onTab("tools")}>
                Manage
              </Button>
            }
          />
          <ul>
            {project.tools.slice(0, 8).map((tool, index) => (
              <li
                key={tool.id}
                className={cn("flex items-center gap-2.5 px-4 py-2", index > 0 && "border-t border-border", !tool.enabled && "opacity-50")}
              >
                {tool.source === "api" && tool.http ? <MethodBadge method={tool.http.method} /> : null}
                <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">{tool.name}</span>
                <span className="hidden max-w-[32ch] truncate text-[11px] text-faint sm:block">{tool.description}</span>
                {tool.destructive ? <Badge tone="danger">destructive</Badge> : null}
                <Badge tone={tool.enabled ? "success" : "neutral"}>{tool.enabled ? "on" : "off"}</Badge>
              </li>
            ))}
          </ul>
          {project.tools.length > 8 ? (
            <div className="border-t border-border px-4 py-2 text-[11px] text-faint">
              +{project.tools.length - 8} more tools
            </div>
          ) : null}
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader
            title="Project activity"
            actions={
              <Button size="sm" variant="ghost" onClick={() => onTab("logs")} icon={<ScrollText size={11} />}>
                Logs
              </Button>
            }
          />
          {activityData?.events.length ? (
            <div className="p-1.5">
              <ActivityList events={activityData.events} dense />
            </div>
          ) : (
            <p className="px-4 py-8 text-center text-[12px] text-faint">No activity recorded for this server yet.</p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Quick actions" />
          <div className="grid gap-1.5 p-3">
            <QuickAction icon={<Play size={13} />} label="Test a tool" hint="Call it for real over MCP" onClick={() => onTab("test")} />
            <QuickAction icon={<Blocks size={13} />} label="Connect a client" hint="Claude Desktop, Claude Code, or JSON" onClick={() => onTab("connect")} />
            <QuickAction icon={<Settings2 size={13} />} label="Edit settings" hint="Auth, base URL, session" onClick={() => onTab("settings")} />
            <QuickAction
              icon={<FolderOpen size={13} />}
              label="Open project folder"
              hint="Inspect the generated source"
              onClick={() =>
                api.projects.openFolder(project.id).catch(() => undefined)
              }
            />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10.5px] uppercase tracking-[0.06em] text-faint">{label}</dt>
      <dd className="mt-0.5 text-[12.5px] text-muted">{children}</dd>
    </div>
  );
}

function QuickAction({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2.5 rounded-[7px] px-2.5 py-2 text-left transition-colors hover:bg-hover"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-border bg-elevated text-faint transition-colors group-hover:text-ink">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-medium text-ink">{label}</span>
        <span className="block text-[10.5px] text-faint">{hint}</span>
      </span>
      <ChevronRight size={12} className="text-faint" />
    </button>
  );
}

/* --------------------------------- Tools ---------------------------------- */

function ToolsTab({ project, onJob }: { project: RelayProject; onJob: (jobId: string) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ToolDefinition | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [destructive, setDestructive] = useState<ToolDefinition | null>(null);

  const save = useMutation({
    mutationFn: (tools: ToolDefinition[]) =>
      api.projects.update(project.id, { tools, regenerate: true }),
    onSuccess: (result) => {
      toast.success("Tools saved", "The server is rebuilding with the new tool surface.");
      if (result.jobId) onJob(result.jobId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      setEditing(null);
      setIsNew(false);
    },
    onError: (error: unknown) => toast.error("Could not save tools", error instanceof ApiError ? error.message : undefined),
  });

  const toggle = (tool: ToolDefinition, enabled: boolean) => {
    if (enabled && tool.destructive && !tool.destructiveAcknowledged) {
      setDestructive(tool);
      return;
    }
    save.mutate(project.tools.map((item) => (item.id === tool.id ? { ...item, enabled } : item)));
  };

  const removeTool = (tool: ToolDefinition) => {
    if (project.tools.filter((item) => item.enabled).length <= 1 && tool.enabled) {
      toast.error("Keep at least one tool", "A server needs at least one enabled tool.");
      return;
    }
    save.mutate(project.tools.filter((item) => item.id !== tool.id));
  };

  const submitTool = (next: ToolDefinition) => {
    const normalized =
      next.source === "api"
        ? rebuildApiSchema({
            ...next,
            http: next.http
              ? {
                  ...next.http,
                  parameters: [
                    ...parametersFromPath(next.http.path).filter(
                      (parameter) => !next.http!.parameters.some((existing) => existing.name === parameter.name && existing.in === "path"),
                    ),
                    ...next.http.parameters,
                  ],
                }
              : next.http,
          })
        : { ...next, inputSchema: next.browser ? schemaFromSteps(next.browser.steps) : next.inputSchema };
    const tools = isNew
      ? [...project.tools, normalized]
      : project.tools.map((tool) => (tool.id === normalized.id ? normalized : tool));
    save.mutate(tools);
  };

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHeader
          title="Tool surface"
          description="Enabling or editing a tool rewrites and rebuilds the generated server."
          actions={
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus size={12} />}
              onClick={() => {
                const taken = new Set(project.tools.map((tool) => tool.name));
                setEditing(
                  project.sourceType === "website" ? manualTool(taken) : emptyApiTool(taken, project.config.baseUrl ?? ""),
                );
                setIsNew(true);
              }}
            >
              Add tool
            </Button>
          }
        />
        <ul>
          {project.tools.map((tool, index) => (
            <li
              key={tool.id}
              className={cn("flex items-start gap-3 px-4 py-3", index > 0 && "border-t border-border", !tool.enabled && "opacity-60")}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={tool.enabled}
                aria-label={`${tool.enabled ? "Disable" : "Enable"} ${tool.name}`}
                onClick={() => toggle(tool, !tool.enabled)}
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border",
                  tool.enabled ? "border-accent bg-accent text-[color:var(--accent-contrast)]" : "border-border-strong bg-input",
                )}
              >
                {tool.enabled ? <Check size={11} strokeWidth={3} /> : null}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {tool.source === "api" && tool.http ? <MethodBadge method={tool.http.method} /> : null}
                  <span className="font-mono text-[12px] font-medium text-ink">{tool.name}</span>
                  {tool.source === "api" && tool.http ? (
                    <span className="font-mono text-[10.5px] text-faint">{tool.http.path}</span>
                  ) : (
                    <span className="font-mono text-[10.5px] text-faint">
                      {tool.browser?.steps.length} steps · {tool.browser?.resultMode}
                    </span>
                  )}
                  {tool.destructive ? <Badge tone="danger">destructive</Badge> : null}
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{tool.description}</p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <Button variant="ghost" size="icon" onClick={() => { setEditing(tool); setIsNew(false); }} aria-label={`Edit ${tool.name}`}>
                  <Settings2 size={12} />
                </Button>
                <Button variant="ghost" size="icon" className="hover:text-danger" onClick={() => removeTool(tool)} aria-label={`Delete ${tool.name}`}>
                  <Trash2 size={12} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Dialog
        open={Boolean(editing)}
        onClose={() => { setEditing(null); setIsNew(false); }}
        title={isNew ? "Add a tool" : "Edit tool"}
        description={editing?.source === "api" ? "The request the generated server will send." : "The Playwright steps the generated server will run."}
        width="lg"
        dismissible={false}
      >
        {editing ? (
          <ToolEditorForm
            tool={editing}
            elements={[]}
            onSubmit={submitTool}
            onCancel={() => { setEditing(null); setIsNew(false); }}
            saving={save.isPending}
          />
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={Boolean(destructive)}
        onClose={() => setDestructive(null)}
        onConfirm={() => {
          if (!destructive) return;
          save.mutate(
            project.tools.map((tool) =>
              tool.id === destructive.id ? { ...tool, enabled: true, destructiveAcknowledged: true } : tool,
            ),
          );
          setDestructive(null);
        }}
        title="Enable a destructive tool?"
        confirmLabel="I understand, enable it"
        destructive
        description={
          <>
            <span className="font-mono text-ink">{destructive?.name}</span> can change or delete data. The generated tool
            will describe itself as destructive.
          </>
        }
      />
    </div>
  );
}

function ToolEditorForm({
  tool: initial,
  elements,
  onSubmit,
  onCancel,
  saving,
}: {
  tool: ToolDefinition;
  elements: DiscoveredElement[];
  onSubmit: (tool: ToolDefinition) => void;
  onCancel: () => void;
  saving?: boolean;
}) {
  const [tool, setTool] = useState(initial);
  const [name, setName] = useState(initial.name);
  const [title, setTitle] = useState(initial.title ?? "");
  const [description, setDescription] = useState(initial.description);

  if (tool.source === "api" && tool.http) {
    return (
      <EndpointEditor
        tool={{ ...tool, name, title, description }}
        onSubmit={(next) => onSubmit({ ...next, name, title: title || undefined, description })}
        footer={(submit, valid) => (
          <>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={!valid} loading={saving}>
              Save tool
            </Button>
          </>
        )}
      />
    );
  }

  const config = tool.browser;
  if (!config) return null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tool name">
          <Input value={name} onChange={(event) => setName(event.target.value)} className="font-mono text-[12.5px]" />
        </Field>
        <Field label="Display title">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} />
      </Field>
      <ActionEditor value={config} onChange={(next) => setTool({ ...tool, browser: next })} elements={elements} />
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!name.trim() || description.trim().length < 3 || config.steps.length === 0}
          onClick={() =>
            onSubmit({
              ...tool,
              name,
              title: title || undefined,
              description,
              inputSchema: schemaFromSteps(config.steps),
            })
          }
        >
          Save tool
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------------- Test ---------------------------------- */

function ToolTestTab({ project }: { project: RelayProject }) {
  return <ToolTester project={project} />;
}

/* ---------------------------------- Logs ---------------------------------- */

function LogsTab({ project }: { project: RelayProject }) {
  const toast = useToast();
  const running = project.status === "running";
  const [stream, setStream] = useState<"all" | "stdout" | "stderr" | "system">("all");
  const [follow, setFollow] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: queryKeys.logs(project.id),
    queryFn: () => api.projects.logs(project.id, 300),
    refetchInterval: running ? 1500 : false,
  });

  const logs = useMemo(
    () => (data?.logs ?? []).filter((line) => stream === "all" || line.stream === stream),
    [data?.logs, stream],
  );
  const lastCount = logs.length;

  useEffect(() => {
    if (follow) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [lastCount, follow]);

  const copyAll = async () => {
    await copyText(logs.map((line) => `[${formatClock(line.createdAt)}] ${line.stream}: ${line.message}`).join("\n"));
    toast.success("Logs copied");
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Server output"
        description={
          running
            ? "Live stdout and stderr from the managed process."
            : "Last known output. Start the server to stream new lines."
        }
        actions={
          <>
            <Badge tone={running ? "success" : "neutral"} dot>
              {running ? "streaming" : "stopped"}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => void refetch()} loading={isFetching} icon={<RefreshCw size={12} />}>
              Refresh
            </Button>
            <Button size="sm" variant="ghost" onClick={copyAll} icon={<Copy size={12} />}>
              Copy
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Select value={stream} onChange={(event) => setStream(event.target.value as typeof stream)} className="h-7 w-[120px] text-[11.5px]">
          <option value="all">All streams</option>
          <option value="stdout">stdout</option>
          <option value="stderr">stderr</option>
          <option value="system">system</option>
        </Select>
        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
          <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} className="h-3 w-3 accent-[color:var(--accent)]" />
          Follow output
        </label>
        <span className="ml-auto font-mono text-[10.5px] text-faint">{logs.length} lines</span>
      </div>
      <div className="h-[420px] overflow-auto bg-[color:var(--input)] p-3 font-mono text-[11px] leading-[1.7]">
        {isLoading ? (
          <div className="flex items-center gap-2 text-faint">
            <Spinner /> Loading logs…
          </div>
        ) : logs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Terminal size={18} className="text-faint" />
            <p className="text-[12px] text-muted">No output yet.</p>
            <p className="max-w-[42ch] text-[11px] text-faint">
              Start the server or run a tool test. Relay captures stdout, stderr, and its own system messages.
            </p>
          </div>
        ) : (
          logs.map((line, index) => (
            <div key={line.id} className="flex gap-2">
              <span className="shrink-0 select-none text-faint">{formatClock(line.createdAt)}</span>
              <span
                className={cn(
                  "w-[52px] shrink-0 select-none uppercase",
                  line.stream === "stderr" ? "text-danger/80" : line.stream === "system" ? "text-info/80" : "text-faint",
                )}
              >
                {line.stream}
              </span>
              <span className={cn("whitespace-pre-wrap break-words", line.stream === "stderr" ? "text-danger/90" : "text-muted")}>
                {line.message}
              </span>
              {index === logs.length - 1 ? <span className="inline-block h-3 w-1 animate-pulse bg-accent/70" /> : null}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </Card>
  );
}

/* -------------------------------- Settings -------------------------------- */

function SettingsTab({
  project,
  onJob,
  onDelete,
  onRefresh,
}: {
  project: RelayProject;
  onJob: (jobId: string) => void;
  onDelete: () => void;
  onRefresh: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: sessionsData } = useSessions();
  const sessions = sessionsData?.sessions ?? [];
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [baseUrl, setBaseUrl] = useState(project.config.baseUrl ?? "");
  const [timeoutMs, setTimeoutMs] = useState(project.config.timeoutMs ?? 45000);
  const [sessionId, setSessionId] = useState(project.config.browserSessionId ?? "");
  const [regenerate, setRegenerate] = useState(false);

  const [authType, setAuthType] = useState(project.config.auth.type);
  const [headerName, setHeaderName] = useState(project.config.auth.headerName ?? "X-API-Key");
  const [credential, setCredential] = useState("");
  const [showCredential, setShowCredential] = useState(false);
  const [headersJson, setHeadersJson] = useState("");
  const [secretStatus, setSecretStatus] = useState(project.config.auth.secretConfigured);

  useEffect(() => {
    api.projects
      .secrets(project.id)
      .then((info) => setSecretStatus(info.secrets.length > 0))
      .catch(() => undefined);
  }, [project.id]);

  const saveDetails = useMutation({
    mutationFn: () =>
      api.projects.update(project.id, {
        name: name.trim(),
        description,
        regenerate,
        config: {
          auth: { type: authType, headerName, scheme: project.config.auth.scheme },
          baseUrl: project.sourceType === "website" ? project.config.baseUrl : baseUrl.trim() || undefined,
          timeoutMs,
          browserSessionId: project.sourceType === "website" ? sessionId : project.config.browserSessionId,
          browserSessionName: project.config.browserSessionName,
          pagination: project.config.pagination,
          sourceDocumentUrl: project.config.sourceDocumentUrl,
        },
      }),
    onSuccess: (result) => {
      toast.success("Settings saved", regenerate ? "The server is rebuilding." : undefined);
      if (result.jobId) onJob(result.jobId);
      onRefresh();
    },
    onError: (error: unknown) => toast.error("Could not save settings", error instanceof ApiError ? error.message : undefined),
  });

  const saveAuth = useMutation({
    mutationFn: () =>
      api.projects.setAuth(project.id, {
        type: authType,
        headerName: authType === "apiKey" ? headerName : undefined,
        value: ["bearer", "apiKey", "basic"].includes(authType) ? credential || undefined : undefined,
        headersJson: authType === "custom" ? headersJson || undefined : undefined,
      }),
    onSuccess: () => {
      setCredential("");
      setSecretStatus(true);
      toast.success("Authentication updated", "New credentials are used the next time the server or a test starts.");
      onRefresh();
    },
    onError: (error: unknown) => toast.error("Could not update authentication", error instanceof ApiError ? error.message : undefined),
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader title="Details" description="Rename the server or change where requests go." />
          <div className="space-y-4 p-4 sm:p-5">
            <Field label="Name">
              <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
            </Field>
            <Field label="Description">
              <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={400} />
            </Field>
            {project.sourceType !== "website" ? (
              <Field label="Base URL" hint="Applied to every tool unless a tool overrides it.">
                <Input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} type="url" className="font-mono text-[12px]" />
              </Field>
            ) : (
              <Field label="Browser session" hint="The generated server opens this Chromium profile.">
                <Select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
                  <option value="">Choose a session…</option>
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name} {session.status === "open" ? "· open" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Timeout (ms)">
                <Input
                  type="number"
                  min={1000}
                  max={300000}
                  value={timeoutMs}
                  onChange={(event) => setTimeoutMs(Number(event.target.value) || 45000)}
                  className="font-mono text-[12px]"
                />
              </Field>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    checked={regenerate}
                    onChange={(event) => setRegenerate(event.target.checked)}
                    className="h-3.5 w-3.5 accent-[color:var(--accent)]"
                  />
                  Rebuild after saving
                </label>
              </div>
            </div>
            <div className="flex justify-end border-t border-border pt-3">
              <Button
                variant="primary"
                onClick={() => saveDetails.mutate()}
                loading={saveDetails.isPending}
                disabled={name.trim().length < 2}
              >
                Save details
              </Button>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Authentication"
            description="Credentials are encrypted locally. Existing values are never displayed."
            actions={
              <Badge tone={secretStatus ? "success" : "neutral"} dot>
                {secretStatus ? "credential stored" : "no credential"}
              </Badge>
            }
          />
          <div className="space-y-4 p-4 sm:p-5">
            {project.sourceType === "website" ? (
              <Notice tone="neutral" icon={<Globe size={13} />}>
                Website projects authenticate through the browser profile. Sign in inside the session when it is open in
                Relay; the generated server reuses that profile without exporting cookies.
              </Notice>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Type">
                    <Select
                      value={authType}
                      onChange={(event) => setAuthType(event.target.value as typeof authType)}
                    >
                      <option value="none">No authentication</option>
                      <option value="bearer">Bearer token</option>
                      <option value="apiKey">API key header</option>
                      <option value="basic">Basic auth</option>
                      <option value="custom">Custom headers</option>
                    </Select>
                  </Field>
                  {authType === "apiKey" ? (
                    <Field label="Header name">
                      <Input value={headerName} onChange={(event) => setHeaderName(event.target.value)} className="font-mono text-[12px]" />
                    </Field>
                  ) : (
                    <div />
                  )}
                </div>

                {["bearer", "apiKey", "basic"].includes(authType) ? (
                  <Field
                    label={authType === "basic" ? "Username:password" : "New credential"}
                    hint="Leave blank to keep the stored credential. Entering a new value replaces it."
                  >
                    <Input
                      type={showCredential ? "text" : "password"}
                      value={credential}
                      onChange={(event) => setCredential(event.target.value)}
                      placeholder="••••••••  (unchanged)"
                      autoComplete="off"
                      className="font-mono text-[12px]"
                      icon={<KeyRound size={13} />}
                      suffix={
                        <button
                          type="button"
                          onClick={() => setShowCredential((current) => !current)}
                          className="rounded p-1 text-faint hover:text-ink"
                          aria-label={showCredential ? "Hide credential" : "Show credential"}
                        >
                          {showCredential ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      }
                    />
                  </Field>
                ) : null}

                {authType === "custom" ? (
                  <Field label="Custom headers (JSON)" hint="Leave blank to keep the stored value.">
                    <Textarea
                      value={headersJson}
                      onChange={(event) => setHeadersJson(event.target.value)}
                      placeholder={'{\n  "X-API-Key": "…"\n}'}
                      rows={4}
                      className="font-mono text-[11.5px]"
                    />
                  </Field>
                ) : null}

                <div className="flex justify-end border-t border-border pt-3">
                  <Button variant="secondary" onClick={() => saveAuth.mutate()} loading={saveAuth.isPending}>
                    Update authentication
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader title="Generated project" description="A normal Node project you own." />
          <div className="space-y-3 p-4">
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Folder</p>
              <p className="mt-0.5 break-all font-mono text-[10.5px] text-muted">{project.projectPath}</p>
            </div>
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Entry</p>
              <p className="mt-0.5 break-all font-mono text-[10.5px] text-muted">{project.entryPath}</p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                icon={<FolderOpen size={12} />}
                onClick={() => api.projects.openFolder(project.id).catch(() => undefined)}
              >
                Open folder
              </Button>
              <a href={api.projects.exportUrl(project.id)} download>
                <Button size="sm" variant="secondary" icon={<Download size={12} />}>
                  Export ZIP
                </Button>
              </a>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden border-danger/25">
          <CardHeader title="Danger zone" description="This stops the server and removes files." />
          <div className="p-4">
            <Button variant="danger" icon={<Trash2 size={13} />} onClick={onDelete}>
              Delete this server
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------- Connect --------------------------------- */

function ConnectTab({ project }: { project: RelayProject }) {
  const toast = useToast();
  const { data, isLoading, error, refetch } = useQuery<ConnectInfo>({
    queryKey: ["connect", project.id],
    queryFn: () => api.projects.connect(project.id),
  });
  const { data: clientsData } = useClients();
  const [addOpen, setAddOpen] = useState(false);
  const [includeCredentials, setIncludeCredentials] = useState(false);
  const [written, setWritten] = useState<{ configPath: string; backupPath: string } | null>(null);

  const addClaude = useMutation({
    mutationFn: () => api.projects.addClaudeDesktop(project.id, includeCredentials),
    onSuccess: (result) => {
      setWritten(result);
      setAddOpen(false);
      toast.success("Claude Desktop configured", "A backup of the previous config was created.");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not update Claude Desktop", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  if (isLoading) {
    return (
      <Card>
        <div className="flex items-center gap-2 p-6 text-[12.5px] text-muted">
          <Spinner /> Building client configuration…
        </div>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<CircleAlert size={18} />}
        title="Could not build the connection info"
        description={error instanceof Error ? error.message : "Try again."}
        actions={<Button variant="secondary" onClick={() => void refetch()}>Retry</Button>}
      />
    );
  }

  const clients = clientsData?.clients ?? data.clients;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader
            title="Client configuration"
            description="Paste this into any MCP client that supports stdio servers."
            actions={<CopyButton value={data.config} label="Copy JSON" />}
          />
          <div className="space-y-3 p-4">
            <CodeBlock code={data.config} language="json" maxHeight={300} />
            {data.note ? <Notice tone="warning">{data.note}</Notice> : null}
            {written ? (
              <Notice tone="success" title="Claude Desktop updated">
                Wrote <span className="font-mono text-[11px]">{written.configPath}</span>. Backup at{" "}
                <span className="font-mono text-[11px]">{written.backupPath}</span>.
              </Notice>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={<Rocket size={13} />}
                onClick={() => {
                  setIncludeCredentials(false);
                  setAddOpen(true);
                }}
              >
                Add to Claude Desktop
              </Button>
              <Button variant="secondary" icon={<ExternalLink size={12} />} onClick={() => void refetch()}>
                Refresh
              </Button>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Claude Code"
            description="One command to register the generated server."
            actions={<CopyButton value={data.claudeCode} />}
          />
          <div className="p-4">
            <CodeBlock code={data.claudeCode} language="shell" maxHeight={120} wrap />
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader title="Detected clients" description="Read from standard config locations on this machine." />
          <ul>
            {clients.map((client, index) => (
              <li key={client.id} className={cn("flex items-start gap-2.5 px-4 py-3", index > 0 && "border-t border-border")}>
                <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", client.detected ? "bg-success" : "bg-[color:var(--text-3)]")} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium text-ink">{client.name}</p>
                  <p className="break-all font-mono text-[10.5px] text-faint">{client.detail ?? client.configPath ?? "Not found"}</p>
                </div>
                <Badge tone={client.detected ? "success" : "neutral"}>{client.detected ? "found" : "missing"}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Paths" description="Useful when wiring a client by hand." />
          <div className="space-y-3 p-4">
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Server entry</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-[10.5px] text-muted">{data.entryPath}</code>
                <CopyButton value={data.entryPath} size="icon" />
              </div>
            </div>
            <Divider />
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Working directory</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-[10.5px] text-muted">{data.projectPath}</code>
                <CopyButton value={data.projectPath} size="icon" />
              </div>
            </div>
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Server key</p>
              <p className="mt-1 font-mono text-[10.5px] text-muted">{data.slug}</p>
            </div>
          </div>
        </Card>

        <Notice tone="neutral" icon={<ShieldAlert size={13} />} title="Credentials in configs">
          By default the snippet contains placeholders, not your stored credential. Adding to Claude Desktop can include
          the credential if you explicitly opt in; the config file is written with user-only permissions where supported.
        </Notice>
      </div>

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add to Claude Desktop"
        description="Relay updates claude_desktop_config.json and keeps a timestamped backup."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => addClaude.mutate()} loading={addClaude.isPending} disabled={!clients.some((client) => client.id === "claude-desktop" && client.detected)}>
              Update config
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[12.5px] leading-relaxed text-muted">
          {!clients.some((client) => client.id === "claude-desktop" && client.detected) ? (
            <Notice tone="warning" title="Claude Desktop was not detected">
              Install Claude Desktop first, open it once, then refresh this page.
            </Notice>
          ) : null}
          <label className="flex items-start gap-2 rounded-[8px] border border-border bg-elevated/30 p-3">
            <input
              type="checkbox"
              checked={includeCredentials}
              onChange={(event) => setIncludeCredentials(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[color:var(--accent)]"
            />
            <span>
              Include the stored credential in the written config. Without this, the config contains a placeholder and
              tool calls will fail until you edit it.
            </span>
          </label>
          <p className="text-[11.5px] text-faint">
            The existing config is backed up before writing. Restart Claude Desktop to pick up the change.
          </p>
        </div>
      </Dialog>
    </div>
  );
}

export { ToolEditorForm };
