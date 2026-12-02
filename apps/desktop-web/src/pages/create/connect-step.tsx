import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileJson,
  FileUp,
  Globe,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ScanSearch,
  Sparkles,
  X,
} from "lucide-react";
import type { ApiAnalysis, BrowserSession, WebsiteInspection } from "@relay/shared";
import { api, ApiError } from "../../lib/api";
import { queryKeys, useSessions } from "../../hooks/use-app-data";
import { useJob } from "../../hooks/use-job";
import { useToast } from "../../hooks/use-toast";
import { cn, hostOf } from "../../lib/utils";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Notice } from "../../components/ui/card";
import { EmptyState, Spinner } from "../../components/ui/empty-state";
import { Field } from "../../components/ui/field";
import { Input, Textarea } from "../../components/ui/input";
import { Tabs } from "../../components/ui/tabs";
import { Dialog } from "../../components/ui/dialog";
import { JobProgress } from "../../components/job-progress";
import { toolFromOperation, readSpecFile, suggestProjectName, type WizardState } from "./wizard-types";

type InputMode = "file" | "url" | "paste";

export function ConnectStep({
  state,
  patch,
  onContinue,
  autoDemo,
}: {
  state: WizardState;
  patch: (value: Partial<WizardState>) => void;
  onContinue: () => void;
  autoDemo?: boolean;
}) {
  return (
    <div className="space-y-5">
      {state.sourceType === "website" ? (
        <WebsiteConnect state={state} patch={patch} onContinue={onContinue} />
      ) : (
        <ApiConnect state={state} patch={patch} onContinue={onContinue} autoDemo={autoDemo} />
      )}
    </div>
  );
}

/* ------------------------------- API sources ------------------------------ */

function ApiConnect({
  state,
  patch,
  onContinue,
  autoDemo,
}: {
  state: WizardState;
  patch: (value: Partial<WizardState>) => void;
  onContinue: () => void;
  autoDemo?: boolean;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<InputMode>(state.fileName ? "file" : state.specUrl ? "url" : "file");
  const [docUrl, setDocUrl] = useState(state.specUrl);
  const [apiBaseUrl, setApiBaseUrl] = useState(state.baseUrl);
  const [dragging, setDragging] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const applied = useRef<string | null>(null);
  const isDocMode = state.sourceType === "api";

  const { data: jobData, refetch } = useJob(jobId);
  const job = jobData?.job;

  useEffect(() => {
    if (!job || job.status !== "succeeded") return;
    if (applied.current === job.id) return;
    applied.current = job.id;
    const analysis = job.result as ApiAnalysis;
    const taken = new Set<string>();
    const tools = analysis.operations.map((operation) => toolFromOperation(operation, taken));
    const suggested = analysis.suggestedAuth;
    patch({
      analysis,
      analysisWarnings: analysis.warnings,
      baseUrl: analysis.baseUrl ?? state.baseUrl,
      name: state.name || suggestProjectName({ ...state, analysis }),
      description: state.description || analysis.description || "",
      sourceUrl: analysis.baseUrl ?? state.sourceUrl,
      tools: tools.length ? tools : state.tools,
      authType: suggested && suggested.type !== "none" ? suggested.type : state.authType,
      authHeaderName: suggested?.headerName ?? state.authHeaderName,
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    toast.success("Document read", `${analysis.operations.length} operations discovered.`);
  }, [job, patch, queryClient, state, toast]);

  const analyze = useMutation({
    mutationFn: async () => {
      if (isDocMode) {
        if (!docUrl.trim()) throw new Error("Enter the API documentation URL.");
        return api.analyze.api({ url: docUrl.trim(), baseUrl: apiBaseUrl.trim() || undefined });
      }
      if (mode === "file") {
        if (!state.specText.trim()) throw new Error("Choose an OpenAPI file first.");
        return api.analyze.openapi({ text: state.specText, fileName: state.fileName || "openapi.json", baseUrl: apiBaseUrl.trim() || undefined });
      }
      if (mode === "url") {
        if (!docUrl.trim()) throw new Error("Enter the URL of the OpenAPI document.");
        return api.analyze.openapi({ url: docUrl.trim(), baseUrl: apiBaseUrl.trim() || undefined });
      }
      if (!state.specText.trim()) throw new Error("Paste an OpenAPI document first.");
      return api.analyze.openapi({ text: state.specText, fileName: "pasted-openapi", baseUrl: apiBaseUrl.trim() || undefined });
    },
    onSuccess: (result) => {
      setJobId(result.job.id);
      queryClient.setQueryData(["job", result.job.id], { job: result.job });
    },
    onError: (error: unknown) => {
      toast.error("Could not start the analysis", error instanceof Error ? error.message : "Try again.");
    },
  });

  const loadDemo = useMutation({
    mutationFn: () => api.sampleOpenApi(),
    onSuccess: async (result) => {
      const text = JSON.stringify(result.spec, null, 2);
      patch({ specText: text, fileName: "relay-demo-api.json", name: "Relay Demo API", specUrl: "" });
      setMode("paste");
      const started = await api.analyze.openapi({ text, fileName: "relay-demo-api.json" });
      setJobId(started.job.id);
      queryClient.setQueryData(["job", started.job.id], { job: started.job });
    },
    onError: () => toast.error("Could not load the demo document"),
  });

  const demoStarted = useRef(false);
  useEffect(() => {
    if (!autoDemo || demoStarted.current || state.analysis) return;
    demoStarted.current = true;
    loadDemo.mutate();
    // Only run for the demo entry point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDemo]);

  const handleFile = async (file: File) => {
    try {
      const text = await readSpecFile(file);
      patch({ specText: text, fileName: file.name, specUrl: "" });
      setMode("file");
      toast.success("File loaded", `${file.name} · ${(file.size / 1024).toFixed(0)} KB`);
    } catch (error) {
      toast.error("Could not read that file", error instanceof Error ? error.message : undefined);
    }
  };

  const analysis = state.analysis;
  const busy = analyze.isPending || job?.status === "running";

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader
          title={isDocMode ? "Point Relay at API documentation" : "Provide an OpenAPI document"}
          description={
            isDocMode
              ? "Relay fetches the page, looks for a linked OpenAPI JSON/YAML document, and falls back to manual endpoints when it finds none."
              : "Upload a file, fetch a URL, or paste JSON/YAML. Local and safe remote $refs are resolved."
          }
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => loadDemo.mutate()}
              loading={loadDemo.isPending}
              icon={<Sparkles size={13} />}
            >
              Load demo API
            </Button>
          }
        />

        <div className="space-y-4 p-4 sm:p-5">
          {isDocMode ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Documentation URL" hint="A public http(s) page. Localhost and private ranges are blocked by default.">
                <Input
                  value={docUrl}
                  onChange={(event) => setDocUrl(event.target.value)}
                  placeholder="https://docs.example.com/api"
                  icon={<Globe size={13} />}
                  type="url"
                  autoComplete="off"
                />
              </Field>
              <Field label="API base URL" hint="Optional. Used for requests and shown to you before generating.">
                <Input
                  value={apiBaseUrl}
                  onChange={(event) => setApiBaseUrl(event.target.value)}
                  placeholder="https://api.example.com/v1"
                  type="url"
                  autoComplete="off"
                />
              </Field>
            </div>
          ) : (
            <>
              <Tabs
                value={mode}
                onChange={setMode}
                items={[
                  { value: "file", label: "Upload file", icon: <FileUp size={12} /> },
                  { value: "url", label: "From URL", icon: <Globe size={12} /> },
                  { value: "paste", label: "Paste", icon: <FileJson size={12} /> },
                ]}
              />

              {mode === "file" ? (
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    const file = event.dataTransfer.files?.[0];
                    if (file) void handleFile(file);
                  }}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-[10px] border border-dashed px-6 py-8 text-center transition-colors",
                    dragging ? "border-accent bg-accent-soft" : "border-border bg-input/40 hover:border-border-strong",
                  )}
                >
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".json,.yaml,.yml,application/json,text/yaml"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleFile(file);
                      event.target.value = "";
                    }}
                  />
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-surface text-faint">
                    <FileUp size={17} />
                  </span>
                  {state.fileName ? (
                    <>
                      <p className="text-[13px] font-medium text-ink">{state.fileName}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-faint">
                        {(state.specText.length / 1024).toFixed(1)} KB loaded
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                          Replace file
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => patch({ specText: "", fileName: "" })}
                          icon={<X size={12} />}
                        >
                          Remove
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-[13px] font-medium text-ink">Drop an OpenAPI file here</p>
                      <p className="mt-0.5 text-[12px] text-muted">JSON or YAML, up to 8 MB</p>
                      <Button className="mt-3" size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                        Choose file
                      </Button>
                    </>
                  )}
                </div>
              ) : null}

              {mode === "url" ? (
                <Field label="OpenAPI document URL" hint="Must return JSON or YAML. Redirects are followed safely.">
                  <Input
                    value={docUrl}
                    onChange={(event) => setDocUrl(event.target.value)}
                    placeholder="https://api.example.com/openapi.json"
                    icon={<Globe size={13} />}
                    type="url"
                    autoComplete="off"
                  />
                </Field>
              ) : null}

              {mode === "paste" ? (
                <Field label="OpenAPI JSON or YAML" hint="Paste the entire document. Nothing is sent anywhere.">
                  <Textarea
                    value={state.specText}
                    onChange={(event) => patch({ specText: event.target.value, fileName: state.fileName || "pasted-openapi" })}
                    placeholder={'openapi: "3.1.0"\ninfo:\n  title: My API\n  version: 1.0.0\npaths: {}'}
                    className="min-h-[180px] font-mono text-[11.5px]"
                    spellCheck={false}
                  />
                </Field>
              ) : null}

              <Field label="API base URL" hint="Optional override. Relay uses the document's servers entry otherwise.">
                <Input
                  value={apiBaseUrl}
                  onChange={(event) => setApiBaseUrl(event.target.value)}
                  placeholder="https://api.example.com/v1"
                  type="url"
                  autoComplete="off"
                />
              </Field>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-[11.5px] text-faint">
              {isDocMode
                ? "Relay reads public pages only and never guesses endpoints that aren’t documented."
                : "Your document is parsed locally. Only remote $refs are fetched, and private addresses are blocked."}
            </p>
            <Button
              variant="primary"
              onClick={() => analyze.mutate()}
              loading={analyze.isPending}
              icon={<ScanSearch size={14} />}
              disabled={busy}
            >
              {isDocMode ? "Read documentation" : "Analyze document"}
            </Button>
          </div>
        </div>
      </Card>

      {job ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Analysis"
            description={job.status === "running" ? "Reading the source…" : job.status === "failed" ? "The source could not be read." : "Review what was found."}
            actions={
              job.status === "failed" ? (
                <Button size="sm" variant="ghost" onClick={() => void refetch()} icon={<RefreshCw size={12} />}>
                  Refresh
                </Button>
              ) : null
            }
          />
          <div className="p-4 sm:p-5">
            <JobProgress job={job} />
          </div>
        </Card>
      ) : null}

      {analysis ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={analysis.title}
            description={analysis.description ?? `${analysis.operations.length} operations discovered.`}
            eyebrow={analysis.kind === "openapi" ? "OpenAPI" : "Documentation"}
            actions={
              <div className="flex items-center gap-2">
                <Badge tone={analysis.operations.length ? "success" : "warning"} dot>
                  {analysis.operations.length ? `${analysis.operations.length} operations` : "No operations"}
                </Badge>
              </div>
            }
          />
          <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:p-5">
            <dl className="grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-2">
              <div>
                <dt className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Base URL</dt>
                <dd className="truncate font-mono text-[11.5px] text-muted">{analysis.baseUrl ?? "Not specified"}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Version</dt>
                <dd className="font-mono text-[11.5px] text-muted">{analysis.version ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Security</dt>
                <dd className="text-muted">
                  {analysis.securitySchemes.length
                    ? analysis.securitySchemes.map((scheme) => `${scheme.name} (${scheme.type})`).join(", ")
                    : "None declared"}
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Tags</dt>
                <dd className="text-muted">
                  {[...new Set(analysis.operations.flatMap((operation) => operation.tags))].slice(0, 4).join(", ") || "—"}
                </dd>
              </div>
            </dl>
            <div className="flex items-end sm:justify-end">
              <Button variant="primary" onClick={onContinue} iconRight={<ArrowRight size={13} />}>
                Choose tools
              </Button>
            </div>
          </div>
          {analysis.warnings.length ? (
            <div className="space-y-2 border-t border-border p-4 pt-3">
              {analysis.warnings.map((warning) => (
                <div key={warning} className="flex items-start gap-2 text-[12px] text-muted">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0 text-warning" />
                  {warning}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {!analysis && job?.status === "failed" && state.sourceType === "api" ? (
        <Notice
          tone="warning"
          title="No usable API definition"
          icon={<AlertTriangle size={14} />}
          actions={
            <Button size="sm" variant="secondary" onClick={onContinue}>
              Build manually
            </Button>
          }
        >
          You can continue and define endpoints yourself in the next step. Relay will not pretend it discovered tools it
          could not read.
        </Notice>
      ) : null}
    </>
  );
}

/* ----------------------------- Website source ----------------------------- */

function WebsiteConnect({
  state,
  patch,
  onContinue,
}: {
  state: WizardState;
  patch: (value: Partial<WizardState>) => void;
  onContinue: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: sessionsData, isLoading: sessionsLoading } = useSessions();
  const sessions = sessionsData?.sessions ?? [];
  const [pageUrl, setPageUrl] = useState(state.url || "https://");
  const [jobId, setJobId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newSessionName, setNewSessionName] = useState("");
  const applied = useRef<string | null>(null);

  const { data: jobData } = useJob(jobId);
  const job = jobData?.job;

  const selectedSession: BrowserSession | undefined = sessions.find((session) => session.id === state.sessionId);

  useEffect(() => {
    if (sessions.length && !state.sessionId) patch({ sessionId: sessions[0].id });
  }, [sessions, state.sessionId, patch]);

  useEffect(() => {
    if (!job || job.status !== "succeeded") return;
    if (applied.current === job.id) return;
    applied.current = job.id;
    const inspection = job.result as WebsiteInspection;
    patch({
      inspection,
      url: inspection.url,
      name: state.name || suggestProjectName({ ...state, url: inspection.url }),
      description: state.description || inspection.description || "",
      sourceUrl: inspection.url,
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    toast.success("Page inspected", `${inspection.elements.length} elements · ${inspection.forms.length} forms`);
  }, [job, patch, queryClient, toast, state]);

  const createSession = useMutation({
    mutationFn: () => api.sessions.create(newSessionName.trim()),
    onSuccess: ({ session }) => {
      patch({ sessionId: session.id });
      setCreateOpen(false);
      setNewSessionName("");
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
      toast.success("Browser session created", session.name);
    },
    onError: (error: unknown) =>
      toast.error("Could not create the session", error instanceof ApiError ? error.message : undefined),
  });

  const inspect = useMutation({
    mutationFn: async () => {
      if (!state.sessionId) throw new Error("Choose or create a browser session first.");
      if (!pageUrl.trim() || pageUrl === "https://") throw new Error("Enter the page URL to inspect.");
      return api.analyze.website({ sessionId: state.sessionId, url: pageUrl.trim() });
    },
    onSuccess: (result) => {
      setJobId(result.job.id);
      queryClient.setQueryData(["job", result.job.id], { job: result.job });
    },
    onError: (error: unknown) =>
      toast.error("Could not start the inspection", error instanceof Error ? error.message : undefined),
  });

  const openSession = useMutation({
    mutationFn: () => api.sessions.open(state.sessionId),
    onSuccess: () => {
      toast.info("Chromium opened", "Sign in in that window, then come back and inspect the page.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    },
    onError: (error: unknown) =>
      toast.error("Could not open the browser", error instanceof ApiError ? error.message : undefined),
  });

  const inspection = state.inspection;
  const busy = inspect.isPending || job?.status === "running";

  const grouped = useMemo(() => {
    const groups = new Map<string, WebsiteInspection["elements"]>();
    for (const element of inspection?.elements ?? []) {
      const list = groups.get(element.kind) ?? [];
      list.push(element);
      groups.set(element.kind, list);
    }
    return [...groups.entries()];
  }, [inspection]);

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader
          title="Connect a browser session"
          description="Relay drives a real Chromium profile. You sign in yourself; Relay never reads or exports your credentials."
          actions={
            <Button size="sm" variant="secondary" icon={<Plus size={12} />} onClick={() => setCreateOpen(true)}>
              New session
            </Button>
          }
        />
        <div className="space-y-4 p-4 sm:p-5">
          {sessionsLoading ? (
            <div className="flex items-center gap-2 text-[12.5px] text-muted">
              <Spinner /> Loading sessions…
            </div>
          ) : sessions.length === 0 ? (
            <EmptyState
              bordered={false}
              icon={<Globe size={18} />}
              title="No browser session yet"
              description="Create a profile to keep logins between runs. Each session is a separate Chromium user data folder."
              actions={
                <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setCreateOpen(true)}>
                  Create a session
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Field label="Browser session" hint="The generated server reuses this exact profile at runtime.">
                <select
                  value={state.sessionId}
                  onChange={(event) => patch({ sessionId: event.target.value })}
                  className="h-9 w-full appearance-none rounded-[8px] border border-border bg-input px-3 text-[13.5px] text-ink focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/[0.12]"
                >
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name} {session.status === "open" ? "· open" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex items-end">
                <Button
                  variant="secondary"
                  onClick={() => openSession.mutate()}
                  loading={openSession.isPending}
                  disabled={!state.sessionId}
                  icon={<ExternalLink size={13} />}
                >
                  Open browser
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Page to automate" hint="Public or local http(s) URL. Sign-in pages work too when using the session.">
              <Input
                value={pageUrl}
                onChange={(event) => setPageUrl(event.target.value)}
                placeholder="https://example.com/app"
                icon={<Globe size={13} />}
                type="url"
                autoComplete="off"
              />
            </Field>
            <div className="flex items-end">
              <Button
                variant="primary"
                onClick={() => inspect.mutate()}
                loading={inspect.isPending}
                disabled={busy || !state.sessionId}
                icon={<ScanSearch size={14} />}
              >
                Open & inspect
              </Button>
            </div>
          </div>

          <Notice tone="neutral" icon={<Globe size={13} />}>
            Inspection opens the page, reads visible labels and form fields, and captures a screenshot. Typed values and
            passwords are never captured. Session data stays in{" "}
            <span className="font-mono text-[11px]">{selectedSession ? "a local profile folder" : "~/.relay/profiles"}</span>.
          </Notice>
        </div>
      </Card>

      {job ? (
        <Card className="overflow-hidden">
          <CardHeader title="Inspection" description={job.status === "running" ? "Chromium is opening the page…" : undefined} />
          <div className="p-4 sm:p-5">
            <JobProgress job={job} />
          </div>
        </Card>
      ) : null}

      {inspection ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={inspection.title || hostOf(inspection.url)}
            description={inspection.url}
            eyebrow="Observed page"
            actions={
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{inspection.elements.length} elements</Badge>
                <Badge tone="neutral">{inspection.forms.length} forms</Badge>
              </div>
            }
          />
          <div className="grid gap-4 p-4 lg:grid-cols-[1.1fr_1fr] sm:p-5">
            <div className="overflow-hidden rounded-[9px] border border-border bg-[color:var(--input)]">
              {inspection.screenshotBase64 ? (
                <img
                  src={inspection.screenshotBase64}
                  alt={`Screenshot of ${inspection.title || inspection.url}`}
                  className="max-h-[320px] w-full object-cover object-top"
                />
              ) : (
                <div className="flex h-[200px] flex-col items-center justify-center gap-2 text-faint">
                  <ImageIcon size={18} />
                  <span className="text-[11.5px]">No screenshot captured</span>
                </div>
              )}
            </div>
            <div className="min-w-0 space-y-3">
              <div>
                <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.07em] text-faint">Visible text</p>
                <p className="line-clamp-4 rounded-[8px] border border-border bg-input/50 p-2.5 text-[11.5px] leading-relaxed text-muted">
                  {inspection.textExcerpt || "The page did not expose readable text."}
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.07em] text-faint">Elements</p>
                <div className="flex flex-wrap gap-1.5">
                  {grouped.slice(0, 5).map(([kind, elements]) => (
                    <Badge key={kind} tone="neutral">
                      {kind} · {elements.length}
                    </Badge>
                  ))}
                  {inspection.forms.length ? <Badge tone="accent">{inspection.forms.length} forms</Badge> : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="primary" size="sm" onClick={onContinue} iconRight={<ArrowRight size={12} />}>
                  Build actions
                </Button>
                <Button variant="secondary" size="sm" onClick={() => inspect.mutate()} loading={inspect.isPending} icon={<RefreshCw size={12} />}>
                  Re-inspect
                </Button>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New browser session"
        description="Each session has its own Chromium profile, so logins never mix."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => createSession.mutate()}
              loading={createSession.isPending}
              disabled={newSessionName.trim().length < 2}
            >
              Create session
            </Button>
          </>
        }
      >
        <Field label="Session name" hint="For example: Acme admin, or Personal Gmail.">
          <Input
            autoFocus
            value={newSessionName}
            onChange={(event) => setNewSessionName(event.target.value)}
            placeholder="Acme admin"
            maxLength={60}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newSessionName.trim().length >= 2) createSession.mutate();
            }}
          />
        </Field>
      </Dialog>
    </>
  );
}
