import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleAlert,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  MousePointerClick,
  Pencil,
  Plus,
  Radio,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserSession, RecordedInteraction } from "@relay/shared";
import { api, ApiError } from "../lib/api";
import { queryKeys, useSessions } from "../hooks/use-app-data";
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
  const sessions = data?.sessions ?? [];

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [renameTarget, setRenameTarget] = useState<BrowserSession | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [navigateTarget, setNavigateTarget] = useState<BrowserSession | null>(null);
  const [navigateUrl, setNavigateUrl] = useState("https://");
  const [recordTarget, setRecordTarget] = useState<BrowserSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BrowserSession | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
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
      toast.info("Chromium opened", "Sign in inside that window. Relay never reads your credentials.");
    },
    onError: (mutationError: unknown) =>
      toast.error("Could not open Chromium", mutationError instanceof ApiError ? mutationError.message : undefined),
  });

  const close = useMutation({
    mutationFn: (id: string) => api.sessions.close(id),
    onSuccess: () => {
      refresh();
      toast.success("Session closed");
    },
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
        description="A session is a persistent Chromium profile. Sign in yourself; Relay reuses the profile for generated MCP servers without exporting cookies."
        actions={
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreateOpen(true)}>
            New session
          </Button>
        }
      />

      <Notice tone="neutral" icon={<Globe size={13} />} title="First time using browser automation?">
        Install the bundled Playwright Chromium once:{" "}
        <code className="rounded border border-border bg-input px-1.5 py-0.5 font-mono text-[11px] text-ink">
          npx playwright install chromium
        </code>{" "}
        — Relay will tell you if it is missing.
      </Notice>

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
          description="Create a profile to automate a logged-in website. Each session is isolated, so your work accounts never mix."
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
              busy={open.isPending && open.variables === session.id}
              onOpen={() => open.mutate(session.id)}
              onClose={() => close.mutate(session.id)}
              onRename={() => {
                setRenameTarget(session);
                setRenameValue(session.name);
              }}
              onNavigate={() => {
                setNavigateTarget(session);
                setNavigateUrl(session.currentUrl && session.currentUrl !== "about:blank" ? session.currentUrl : "https://");
              }}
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

function SessionCard({
  session,
  busy,
  onOpen,
  onClose,
  onRename,
  onNavigate,
  onRecord,
  onUse,
  onDelete,
}: {
  session: BrowserSession;
  busy: boolean;
  onOpen: () => void;
  onClose: () => void;
  onRename: () => void;
  onNavigate: () => void;
  onRecord: () => void;
  onUse: () => void;
  onDelete: () => void;
}) {
  const open = session.status === "open";
  return (
    <Card interactive className="flex flex-col">
      <div className="flex items-start gap-3 p-4 pb-3">
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border",
            open ? "border-success/25 bg-success/10 text-success" : "border-border bg-elevated text-muted",
          )}
        >
          <Globe size={16} />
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
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Profile</span>
          <span className="max-w-[26ch] truncate font-mono text-[10px] text-muted" title={session.profilePath}>
            {truncatePath(session.profilePath, 34)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">Assigned servers</span>
          <span className={cn("font-mono text-[10.5px]", (session.assignedProjectCount ?? 0) > 0 ? "text-ink" : "text-faint")}>
            {session.assignedProjectCount ?? 0}
          </span>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-border bg-elevated/25 p-2.5">
        {open ? (
          <>
            <Button variant="secondary" size="sm" onClick={onNavigate} icon={<Link2 size={11} />}>
              Open page
            </Button>
            <Button variant="secondary" size="sm" onClick={onRecord} icon={<Radio size={11} />}>
              Record
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={onOpen} loading={busy} icon={<ExternalLink size={11} />}>
            Open Chromium
          </Button>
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
