import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Chrome,
  CircleAlert,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  MousePointerClick,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserSession, BrowserStatus, RecordedInteraction } from "@relay/shared";
import { api, ApiError } from "../lib/api";
import { queryKeys, useBrowserStatus, useSessions } from "../hooks/use-app-data";
import { useToast } from "../hooks/use-toast";
import { cn, timeAgo, truncatePath } from "../lib/utils";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardHeader, Notice, PageHeader } from "../components/ui/card";
import { EmptyState, Skeleton, Spinner } from "../components/ui/empty-state";
import { Field } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { Dialog, ConfirmDialog } from "../components/ui/dialog";
import { CopyButton } from "../components/ui/code-block";

export function SessionsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading, error } = useSessions();
  const { data: statusData, isFetching: statusFetching, refetch: refetchStatus } = useBrowserStatus();
  const sessions = data?.sessions ?? [];
  const status = statusData?.status;

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [renameTarget, setRenameTarget] = useState<BrowserSession | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [navigateTarget, setNavigateTarget] = useState<BrowserSession | null>(null);
  const [navigateUrl, setNavigateUrl] = useState("https://");
  const [tabTarget, setTabTarget] = useState<BrowserSession | null>(null);
  const [tabUrl, setTabUrl] = useState("https://accounts.google.com/");
  const [recordTarget, setRecordTarget] = useState<BrowserSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BrowserSession | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    void queryClient.invalidateQueries({ queryKey: queryKeys.browserStatus });
  };

  const create = useMutation({
    mutationFn: () => api.sessions.create(newName.trim()),
    onSuccess: ({ session }) => {
      setCreateOpen(false);
      setNewName("");
      refresh();
      toast.success("Browser session created", session.name);
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not create the session", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const rename = useMutation({
    mutationFn: () => api.sessions.rename(renameTarget!.id, renameValue.trim()),
    onSuccess: () => {
      setRenameTarget(null);
      refresh();
      toast.success("Session renamed");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not rename", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const open = useMutation({
    mutationFn: (id: string) => api.sessions.open(id),
    onSuccess: () => {
      refresh();
      toast.info(
        status?.channel === "chromium" ? "Chromium opened" : "Chrome opened",
        "Sign in manually in that window. Relay never reads your credentials, and Google may still reject automated sessions.",
      );
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not open the browser", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const close = useMutation({
    mutationFn: (id: string) => api.sessions.close(id),
    onSuccess: () => {
      refresh();
      toast.success("Session closed", "The dedicated profile was kept, so the sign-in survives.");
    },
  });

  const connect = useMutation({
    mutationFn: (session: BrowserSession) => api.sessions.connectAccount(session.id),
    onSuccess: (result) => {
      refresh();
      toast.info(
        "Chrome opened for Google sign-in",
        `Sign in manually${result.tab.title ? ` — ${result.tab.title}` : ""}. Relay never sees your password. Google may still reject automated browsers; if it does, use the manual workflow below.`,
      );
    },
    onError: (mutationError: unknown) =>
      toast.error(
        "Could not open Google sign-in",
        mutationError instanceof ApiError ? mutationError.message : undefined,
      ),
  });

  const check = useMutation({
    mutationFn: (session: BrowserSession) => api.sessions.checkAccount(session.id),
    onSuccess: ({ check: result }) => {
      if (result.state === "signed_in") toast.success("Google account connected", result.detail);
      else if (result.state === "signed_out") toast.info("Not signed in yet", result.detail);
      else toast.info("Sign-in state unknown", result.detail);
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not check the account", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const openTab = useMutation({
    mutationFn: (input: { session: BrowserSession; url: string }) =>
      api.sessions.openTab(input.session.id, input.url),
    onSuccess: (result) => {
      setTabTarget(null);
      refresh();
      toast.success("New tab opened", result.tab.title || result.tab.url || "about:blank");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not open the tab", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const activateTab = useMutation({
    mutationFn: (input: { session: BrowserSession; tabId: string }) =>
      api.sessions.activateTab(input.session.id, input.tabId),
    onSuccess: refresh,
    onError: (mutationError: unknown) =>
      toast.error("Could not switch tabs", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const closeTab = useMutation({
    mutationFn: (input: { session: BrowserSession; tabId: string }) =>
      api.sessions.closeTab(input.session.id, input.tabId),
    onSuccess: refresh,
    onError: (mutationError: unknown) =>
      toast.error("Could not close the tab", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const navigateTo = useMutation({
    mutationFn: () => api.sessions.navigate(navigateTarget!.id, navigateUrl.trim()),
    onSuccess: (result) => {
      setNavigateTarget(null);
      refresh();
      toast.success("Page opened", result.title || result.url);
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not open that page", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const remove = useMutation({
    mutationFn: (session: BrowserSession) =>
      api.sessions.remove(session.id, { force: true, deleteFiles: true }),
    onSuccess: () => {
      setDeleteTarget(null);
      setDeleteConfirm("");
      refresh();
      toast.success("Browser session deleted", "The local profile and its signed-in state were removed.");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not delete", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        title="Browser sessions"
        description="Each session is a dedicated browser profile. Relay opens the installed Google Chrome by default, and reuses the same profile for generated MCP servers without exporting cookies."
        actions={
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
            New session
          </Button>
        }
      />

      <BrowserStatusPanel status={status} fetching={statusFetching} onRefresh={() => void refetchStatus()} />

      {error ? (
        <EmptyState
          icon={<CircleAlert size={18} />}
          title="Could not load sessions"
          description={error instanceof Error ? error.message : "The backend is not reachable."}
        />
      ) : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((index) => (
            <Skeleton key={index} className="h-[190px] w-full" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<Globe size={18} />}
          title="No browser sessions"
          description="Create a dedicated browser profile to automate a logged-in website. It is separate from your personal Chrome profile, so work accounts never mix."
          actions={
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
              Create your first session
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sessions.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              status={status}
              busy={open.isPending && open.variables === session.id}
              connectBusy={connect.isPending && connect.variables?.id === session.id}
              checkBusy={check.isPending && check.variables?.id === session.id}
              onOpen={() => open.mutate(session.id)}
              onClose={() => close.mutate(session.id)}
              onConnect={() => connect.mutate(session)}
              onCheck={() => check.mutate(session)}
              onRename={() => {
                setRenameTarget(session);
                setRenameValue(session.name);
              }}
              onNavigate={() => {
                setNavigateTarget(session);
                setNavigateUrl(session.currentUrl && session.currentUrl !== "about:blank" ? session.currentUrl : "https://");
              }}
              onNewTab={() => {
                setTabTarget(session);
                setTabUrl("https://accounts.google.com/");
              }}
              onActivateTab={(tabId) => activateTab.mutate({ session, tabId })}
              onCloseTab={(tabId) => closeTab.mutate({ session, tabId })}
              onRecord={() => setRecordTarget(session)}
              onUse={() => navigate(`/create?source=website&session=${session.id}`)}
              onDelete={() => {
                setDeleteTarget(session);
                setDeleteConfirm("");
              }}
            />
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New browser session"
        description="A separate Chromium user-data folder. Nothing is shared between sessions."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => create.mutate()} loading={create.isPending} disabled={newName.trim().length < 2}>
              Create session
            </Button>
          </>
        }
      >
        <Field label="Session name" hint="For example: Acme admin, Support inbox, or Personal.">
          <Input
            autoFocus
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Acme admin"
            maxLength={60}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newName.trim().length >= 2) create.mutate();
            }}
          />
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename session"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => rename.mutate()} loading={rename.isPending} disabled={renameValue.trim().length < 2}>
              Save name
            </Button>
          </>
        }
      >
        <Field label="Session name">
          <Input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={60} />
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(navigateTarget)}
        onClose={() => setNavigateTarget(null)}
        title={`Open a page in “${navigateTarget?.name ?? ""}”`}
        description="Opens the URL in the managed Chromium window."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNavigateTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => navigateTo.mutate()}
              loading={navigateTo.isPending}
              disabled={!navigateUrl.trim().startsWith("http")}
            >
              Open page
            </Button>
          </>
        }
      >
        <Field label="URL">
          <Input
            autoFocus
            value={navigateUrl}
            onChange={(event) => setNavigateUrl(event.target.value)}
            placeholder="https://example.com"
            type="url"
          />
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(tabTarget)}
        onClose={() => setTabTarget(null)}
        title={`New tab in “${tabTarget?.name ?? ""}”`}
        description="Opens in the visible browser window. Use this for Google sign-in or a second page."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTabTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => tabTarget && openTab.mutate({ session: tabTarget, url: tabUrl })}
              loading={openTab.isPending}
              disabled={!tabUrl.trim() || !tabUrl.trim().startsWith("http")}
            >
              Open tab
            </Button>
          </>
        }
      >
        <Field label="URL" hint="Leave the default to open Google's sign-in page.">
          <Input
            autoFocus
            value={tabUrl}
            onChange={(event) => setTabUrl(event.target.value)}
            placeholder="https://accounts.google.com/"
            type="url"
          />
        </Field>
      </Dialog>

      {recordTarget ? (
        <RecordingDialog
          session={recordTarget}
          onClose={() => setRecordTarget(null)}
          onChange={refresh}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteConfirm("");
        }}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget)}
        title={`Delete “${deleteTarget?.name ?? ""}”?`}
        confirmLabel="Delete profile"
        destructive
        loading={remove.isPending}
        typedConfirmation={deleteTarget?.name}
        confirmationValue={deleteConfirm}
        onConfirmationChange={setDeleteConfirm}
        description={
          <>
            {(deleteTarget?.assignedProjectCount ?? 0) > 0 ? (
              <span className="mb-2 block rounded-[6px] border border-danger/25 bg-danger/[0.06] px-2.5 py-2 text-danger">
                {deleteTarget?.assignedProjectCount} generated server(s) use this session and will no longer be able to
                automate the site.
              </span>
            ) : null}
            This closes Chromium and permanently deletes the local profile, including signed-in state and cookies. There
            is no backup.
          </>
        }
      />
    </div>
  );
}

function BrowserStatusPanel({
  status,
  fetching,
  onRefresh,
}: {
  status?: BrowserStatus;
  fetching: boolean;
  onRefresh: () => void;
}) {
  const channel = status?.channel;
  const chrome = status?.chrome;
  const healthy = channel === "chrome" && chrome?.installed;
  const tone = !status ? "neutral" : healthy ? "success" : "warning";
  const title = !status
    ? "Checking installed browsers…"
    : channel === "chrome"
      ? chrome?.installed
        ? `Using Google Chrome${chrome.version ? ` ${chrome.version}` : ""}`
        : "Google Chrome is not installed"
      : "Using Playwright Chromium";

  return (
    <Notice
      tone={tone}
      icon={<Chrome size={14} />}
      title={title}
      actions={
        <Button variant="ghost" size="sm" onClick={onRefresh} loading={fetching} icon={<RefreshCw size={11} />}>
          Recheck
        </Button>
      }
    >
      <div className="space-y-1">
        <p>
          {status?.warning ??
            (channel === "chromium"
              ? "Google may reject sign-in from Playwright Chromium. Switch to Google Chrome in Settings for Google sites."
              : "Sessions use a dedicated Relay profile. Sign in manually in the visible Chrome window; Relay never reads or copies your personal Chrome profile.")}
        </p>
        <p className="text-[11px] text-faint">
          Profiles: <span className="font-mono">{status?.profileRoot ?? "~/.relay/profiles"}</span>
          {status ? ` · ${status.openSessions} open session${status.openSessions === 1 ? "" : "s"}` : ""}
        </p>
        <p className="text-[11px] text-faint">
          No stealth plugins, fingerprint spoofing, or disabled browser security. If Google still rejects the automated
          session, use <span className="text-muted">Connect account</span> and the manual recording workflow.
        </p>
      </div>
    </Notice>
  );
}

function SessionCard({
  session,
  status,
  busy,
  connectBusy,
  checkBusy,
  onOpen,
  onClose,
  onConnect,
  onCheck,
  onRename,
  onNavigate,
  onNewTab,
  onActivateTab,
  onCloseTab,
  onRecord,
  onUse,
  onDelete,
}: {
  session: BrowserSession;
  status?: BrowserStatus;
  busy: boolean;
  connectBusy: boolean;
  checkBusy: boolean;
  onOpen: () => void;
  onClose: () => void;
  onConnect: () => void;
  onCheck: () => void;
  onRename: () => void;
  onNavigate: () => void;
  onNewTab: () => void;
  onActivateTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onRecord: () => void;
  onUse: () => void;
  onDelete: () => void;
}) {
  const open = session.status === "open";
  const channel = status?.channel ?? "chrome";
  const browserName = channel === "chrome" ? "Google Chrome" : "Playwright Chromium";
  const tabs = session.tabs ?? [];

  return (
    <Card interactive className="flex flex-col">
      <div className="flex items-start gap-3 p-4 pb-3">
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border",
            open ? "border-success/25 bg-success/10 text-success" : "border-border bg-elevated text-muted",
          )}
        >
          {channel === "chrome" ? <Chrome size={16} /> : <Globe size={16} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13.5px] font-semibold text-ink">{session.name}</h3>
            <Badge tone={open ? "success" : "neutral"} dot>
              {open ? "open" : "closed"}
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-[11.5px] text-faint">
            Created {timeAgo(session.createdAt)}
            {session.currentUrl ? (
              <>
                {" · "}
                <a href={session.currentUrl} target="_blank" rel="noreferrer" className="font-mono text-[10.5px] hover:text-muted">
                  {session.currentUrl.replace(/^https?:\/\//, "").slice(0, 42)}
                  <ExternalLink size={9} className="ml-0.5 inline" />
                </a>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button variant="ghost" size="icon" onClick={onRename} aria-label={`Rename ${session.name}`}>
            <Pencil size={12} />
          </Button>
          <Button variant="ghost" size="icon" className="hover:text-danger" onClick={onDelete} aria-label={`Delete ${session.name}`}>
            <Trash2 size={12} />
          </Button>
        </div>
      </div>

      <div className="mx-4 mb-3 space-y-1.5 rounded-[8px] border border-border bg-elevated/30 px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Browser</span>
          <span className="truncate text-[10.5px] text-muted">{browserName}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Profile</span>
          <span className="max-w-[26ch] truncate font-mono text-[10px] text-muted" title={session.profilePath}>
            {truncatePath(session.profilePath, 34)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Sign-in data</span>
          <span className={cn("text-[10.5px]", session.hasProfileData ? "text-ink" : "text-faint")}>
            {session.hasProfileData ? "saved in profile" : "not signed in yet"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Assigned servers</span>
          <span className={cn("font-mono text-[10.5px]", (session.assignedProjectCount ?? 0) > 0 ? "text-ink" : "text-faint")}>
            {session.assignedProjectCount ?? 0}
          </span>
        </div>
      </div>

      {open ? (
        <div className="mx-4 mb-3 overflow-hidden rounded-[8px] border border-border">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-elevated/30 px-2.5 py-1.5">
            <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Tabs · {tabs.length}</span>
            <button
              type="button"
              onClick={onNewTab}
              className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10.5px] text-muted transition-colors hover:bg-hover hover:text-ink"
            >
              <Plus size={10} /> New tab
            </button>
          </div>
          <div className="divide-y divide-border">
            {tabs.length === 0 ? (
              <p className="px-2.5 py-2 text-[11px] text-faint">No tabs reported yet.</p>
            ) : (
              tabs.map((tab) => (
                <div
                  key={tab.id}
                  className={cn(
                    "flex items-center gap-1.5 px-2.5 py-1.5",
                    tab.active ? "bg-accent-soft" : "hover:bg-hover",
                  )}
                >
                  <button type="button" onClick={() => onActivateTab(tab.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[11.5px] text-ink">{tab.title || "New tab"}</span>
                    <span className="block truncate font-mono text-[9.5px] text-faint">
                      {tab.url || "about:blank"}
                    </span>
                  </button>
                  {tab.active ? <Badge tone="accent">active</Badge> : null}
                  <button
                    type="button"
                    onClick={() => onCloseTab(tab.id)}
                    aria-label="Close tab"
                    className="rounded-[4px] p-0.5 text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-border bg-elevated/25 p-2.5">
        {open ? (
          <>
            <Button variant="secondary" size="sm" onClick={onNavigate} icon={<Link2 size={11} />}>
              Open page
            </Button>
            <Button variant="secondary" size="sm" onClick={onNewTab} icon={<Plus size={11} />}>
              New tab
            </Button>
            <Button variant="secondary" size="sm" onClick={onRecord} icon={<Radio size={11} />}>
              Record
            </Button>
            <Button variant="secondary" size="sm" onClick={onConnect} loading={connectBusy} icon={<KeyRound size={11} />}>
              Connect account
            </Button>
            <Button variant="ghost" size="sm" onClick={onCheck} loading={checkBusy} icon={<ShieldCheck size={11} />}>
              Check sign-in
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={onOpen} loading={busy} icon={<ExternalLink size={11} />}>
              {channel === "chrome" ? "Open in Chrome" : "Open Chromium"}
            </Button>
            <Button variant="ghost" size="sm" onClick={onConnect} loading={connectBusy} icon={<KeyRound size={11} />}>
              Connect account
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onUse} iconRight={<ArrowRight size={11} />}>
          Use in MCP
        </Button>
      </div>
    </Card>
  );
}

function RecordingDialog({
  session,
  onClose,
  onChange,
}: {
  session: BrowserSession;
  onClose: () => void;
  onChange: () => void;
}) {
  const toast = useToast();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["recording", session.id],
    queryFn: () => api.sessions.recording(session.id),
    refetchInterval: (query) => (query.state.data?.recording ? 1800 : false),
  });

  const start = useMutation({
    mutationFn: () => api.sessions.startRecording(session.id),
    onSuccess: () => {
      void refetch();
      toast.info("Recording started", "Click around the Chromium window. Typed values are not captured.");
    },
    onError: (error: unknown) =>
      toast.error("Could not start recording", error instanceof ApiError ? error.message : undefined),
  });

  const stop = useMutation({
    mutationFn: () => api.sessions.stopRecording(session.id),
    onSuccess: () => {
      void refetch();
      toast.success("Recording stopped");
    },
  });

  const clear = useMutation({
    mutationFn: () => api.sessions.clearRecording(session.id),
    onSuccess: () => {
      void refetch();
      onChange();
    },
  });

  const recording = data?.recording ?? false;
  const interactions = data?.interactions ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Record interactions · ${session.name}`}
      description="Clicks and field focus are recorded as locators. Values, passwords, and cookies are never captured."
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {recording ? (
            <Button variant="danger" onClick={() => stop.mutate()} loading={stop.isPending} icon={<Square size={11} />}>
              Stop recording
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={() => start.mutate()}
              loading={start.isPending}
              icon={<Radio size={12} />}
              disabled={session.status !== "open"}
            >
              Start recording
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        {session.status !== "open" ? (
          <Notice tone="warning" title="Open the session first">
            Recording only works while Relay owns the Chromium window. Open the session, interact with the site, then come
            back.
          </Notice>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge tone={recording ? "danger" : "neutral"} dot>
              {recording ? "recording" : "idle"}
            </Badge>
            <span className="font-mono text-[10.5px] text-faint">{interactions.length} interactions</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => clear.mutate()}
            disabled={!interactions.length}
            loading={clear.isPending}
          >
            Clear list
          </Button>
        </div>

        <div className="max-h-[320px] overflow-y-auto rounded-[9px] border border-border">
          {isLoading ? (
            <div className="flex items-center gap-2 p-4 text-[12px] text-muted">
              <Spinner /> Loading…
            </div>
          ) : interactions.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <MousePointerClick size={17} className="text-faint" />
              <p className="text-[12px] text-muted">No interactions yet.</p>
              <p className="max-w-[38ch] text-[11px] text-faint">
                Start recording, then click or focus fields in the Chromium window. Useful ones become action steps when
                you build a website MCP.
              </p>
            </div>
          ) : (
            interactions.map((interaction: RecordedInteraction, index: number) => (
              <div
                key={interaction.id}
                className={cn("flex items-start gap-2.5 px-3 py-2", index > 0 && "border-t border-border")}
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border border-border bg-elevated font-mono text-[9px] text-faint">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] text-ink">
                    {interaction.action === "click" ? "Click" : "Focus"} · {interaction.name}
                  </p>
                  <p className="truncate font-mono text-[10px] text-faint">
                    {interaction.kind} · {interaction.locator.by}:{interaction.locator.value}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-faint">
                  {new Date(interaction.at).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-faint">
          Recordings are a guide, not a generated server. Build and edit the real action steps in the Create MCP wizard so
          you control parameters and result mode.
        </p>
      </div>
    </Dialog>
  );
}
