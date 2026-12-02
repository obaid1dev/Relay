import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Chrome,
  Database,
  FolderCog,
  FolderOpen,
  HardDrive,
  Info,
  Laptop,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sun,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { AppSettings } from "@relay/shared";
import { api, ApiError } from "../lib/api";
import { queryKeys, useSettings, useUpdateSettings, useBootstrap, useBrowserStatus } from "../hooks/use-app-data";
import { useTheme, type ThemeMode } from "../hooks/use-theme";
import { useToast } from "../hooks/use-toast";
import { cn, truncatePath } from "../lib/utils";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardHeader, Divider, Notice, PageHeader } from "../components/ui/card";
import { Field, Switch } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { SegmentedControl } from "../components/ui/tabs";
import { ConfirmDialog } from "../components/ui/dialog";
import { CopyButton } from "../components/ui/code-block";
import { Skeleton } from "../components/ui/empty-state";

export function SettingsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useSettings();
  const bootstrap = useBootstrap();
  const update = useUpdateSettings();
  const { theme, setTheme } = useTheme();
  const browserStatusQuery = useBrowserStatus();
  const browserStatus = browserStatusQuery.data?.status;

  const settings = data?.settings;
  const system = bootstrap.data?.system;

  const [form, setForm] = useState<AppSettings | null>(null);
  const [confirmAction, setConfirmAction] = useState<"sessions" | "projects" | "reset" | null>(null);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const dirty = useMemo(() => {
    if (!form || !settings) return false;
    return (Object.keys(form) as Array<keyof AppSettings>).some((key) => form[key] !== settings[key]);
  }, [form, settings]);

  const patch = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  const save = useMutation({
    mutationFn: () => {
      if (!form) throw new Error("Settings are still loading.");
      return api.settings.update({
        projectDirectory: form.projectDirectory,
        defaultTimeoutMs: form.defaultTimeoutMs,
        installOnGenerate: form.installOnGenerate,
        launchBrowserVisible: form.launchBrowserVisible,
        browserChannel: form.browserChannel,
        autoStartOnLaunch: form.autoStartOnLaunch,
        allowPrivateNetworkSpecs: form.allowPrivateNetworkSpecs,
        onboardingComplete: form.onboardingComplete,
      });
    },
    onSuccess: ({ settings: next }) => {
      setForm(next);
      queryClient.setQueryData(queryKeys.settings, { settings: next });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      toast.success("Settings saved");
    },
    onError: (error: unknown) =>
      toast.error("Could not save settings", error instanceof ApiError ? error.message : undefined),
  });

  const maintenance = useMutation({
    mutationFn: (action: "sessions" | "projects" | "reset") => {
      if (action === "sessions") return api.settings.clearSessions();
      if (action === "projects") return api.settings.clearProjects();
      return api.settings.reset();
    },
    onSuccess: (_result, action) => {
      setConfirmAction(null);
      setTyped("");
      void queryClient.invalidateQueries();
      toast.success(
        action === "sessions"
          ? "Browser sessions cleared"
          : action === "projects"
            ? "Generated servers cleared"
            : "Relay reset",
        action === "reset" ? "The app is back to a fresh state." : undefined,
      );
    },
    onError: (error: unknown) =>
      toast.error("The action failed", error instanceof ApiError ? error.message : undefined),
  });

  const changeTheme = (next: ThemeMode) => {
    setTheme(next);
    update.mutate({ theme: next });
  };

  const confirmCopy = {
    sessions: {
      title: "Delete every browser session?",
      label: "Delete profiles",
      typed: "delete sessions",
      body: "Relay closes Chromium, deletes every stored profile, and removes the signed-in state and cookies they contain. Generated servers that use a session will stop being able to automate that site.",
    },
    projects: {
      title: "Delete every generated MCP server?",
      label: "Delete servers",
      typed: "delete servers",
      body: "Relay stops all running servers, deletes their project folders, and removes them from the app. Anything you changed inside those folders is lost.",
    },
    reset: {
      title: "Reset all Relay data?",
      label: "Reset everything",
      typed: "reset relay",
      body: "This removes generated servers and files, browser profiles, activity, logs, and preferences. Credentials stored in the local database are deleted as well. This cannot be undone.",
    },
  } as const;

  const activeConfirm = confirmAction ? confirmCopy[confirmAction] : null;

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        title="Settings"
        description="Relay is local-first. These preferences live in a small SQLite database on this machine, alongside the projects it generates."
        actions={
          <Button
            variant="primary"
            icon={<Check size={14} />}
            disabled={!dirty || !form}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            Save changes
          </Button>
        }
      />

      {isLoading || !form ? (
        <div className="space-y-4">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-40 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-5">
            <Card className="overflow-hidden">
              <CardHeader title="Appearance" description="The interface adapts to your choice immediately." />
              <div className="p-4 sm:p-5">
                <SegmentedControl
                  value={theme}
                  onChange={changeTheme}
                  options={[
                    { value: "dark", label: <span className="inline-flex items-center gap-1.5"><Moon size={12} /> Dark</span>, description: "Near-black, blue-tinted" },
                    { value: "light", label: <span className="inline-flex items-center gap-1.5"><Sun size={12} /> Light</span>, description: "Paper and ink" },
                    { value: "system", label: <span className="inline-flex items-center gap-1.5"><Laptop size={12} /> System</span>, description: "Follow the OS" },
                  ]}
                />
                <p className="mt-3 text-[11.5px] text-faint">
                  Theme is also saved to your Relay settings so a fresh install starts the way you expect.
                </p>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader
                title="Generation"
                description="Defaults applied when Relay writes and runs a generated project."
              />
              <div className="space-y-4 p-4 sm:p-5">
                <Field
                  label="Project directory"
                  hint="Absolute path. Generated servers are written to a subfolder here. Relay refuses to write outside it."
                >
                  <Input
                    value={form.projectDirectory}
                    onChange={(event) => patch("projectDirectory", event.target.value)}
                    className="font-mono text-[12px]"
                    spellCheck={false}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-[180px_1fr] sm:items-end">
                  <Field label="Default timeout" hint="Per tool call.">
                    <Input
                      type="number"
                      min={1000}
                      max={300000}
                      step={500}
                      value={form.defaultTimeoutMs}
                      onChange={(event) => patch("defaultTimeoutMs", Number(event.target.value) || 45000)}
                      className="font-mono text-[12px]"
                    />
                  </Field>
                  <p className="pb-1 text-[11.5px] leading-relaxed text-faint">
                    Milliseconds. Generated servers clamp this between 1 second and 5 minutes. Individual projects can
                    override it.
                  </p>
                </div>

                <Divider />

                <div className="divide-y divide-border">
                  <Switch
                    checked={form.installOnGenerate}
                    onChange={(next) => patch("installOnGenerate", next)}
                    label="Install dependencies and build on generate"
                    description="Runs npm install and TypeScript in the new folder. Strongly recommended: an unbuilt server cannot start."
                  />
                  <Switch
                    checked={form.autoStartOnLaunch}
                    onChange={(next) => patch("autoStartOnLaunch", next)}
                    label="Auto-start servers when Relay launches"
                    description="Starts previously running servers at boot. Useful for a stable assistant setup."
                  />
                </div>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader
                title="Browser automation"
                description="Relay opens a real browser with a dedicated profile per session. Your personal Chrome profile is never used."
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw size={11} />}
                    loading={browserStatusQuery.isFetching}
                    onClick={() => void browserStatusQuery.refetch()}
                  >
                    Recheck
                  </Button>
                }
              />
              <div className="space-y-4 p-4 sm:p-5">
                <SegmentedControl
                  value={form.browserChannel}
                  onChange={(next) => patch("browserChannel", next)}
                  options={[
                    {
                      value: "chrome",
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <Chrome size={12} /> Google Chrome
                        </span>
                      ),
                      description: browserStatus?.chrome.installed
                        ? browserStatus.chrome.version
                          ? `Installed · ${browserStatus.chrome.version}`
                          : "Installed"
                        : "Not detected",
                    },
                    {
                      value: "chromium",
                      label: (
                        <span className="inline-flex items-center gap-1.5">
                          <Info size={12} /> Playwright Chromium
                        </span>
                      ),
                      description: browserStatus?.chromium.installed ? "Installed · fallback" : "Not installed",
                    },
                  ]}
                />
                <div className="space-y-1.5 rounded-[8px] border border-border bg-elevated/30 px-3 py-2.5 text-[11.5px]">
                  <Row
                    label="Google Chrome"
                    value={
                      browserStatus
                        ? browserStatus.chrome.installed
                          ? browserStatus.chrome.version ?? "installed"
                          : "not found"
                        : "checking…"
                    }
                    mono
                  />
                  <Row
                    label="Playwright Chromium"
                    value={browserStatus ? (browserStatus.chromium.installed ? "installed" : "not installed") : "checking…"}
                    mono
                  />
                  <Row label="Dedicated profiles" value={browserStatus?.profileRoot ?? "~/.relay/profiles"} mono />
                </div>
                <div className="divide-y divide-border">
                  <Switch
                    checked={form.launchBrowserVisible}
                    onChange={(next) => patch("launchBrowserVisible", next)}
                    label="Show the browser window"
                    description="Keep this on for sign-in and recording. Generated website tools also open a visible window unless you turn this off."
                  />
                </div>
                <Notice
                  tone={form.browserChannel === "chrome" && browserStatus && !browserStatus.chrome.installed ? "warning" : "neutral"}
                  icon={<Chrome size={13} />}
                  title="About Google sign-in"
                >
                  Relay uses Playwright's official Chrome channel and a dedicated profile folder. It never copies cookies
                  from your personal browser, never uses stealth plugins, and never disables browser security. Google may
                  still reject automated sessions; if that happens, sign in manually with{" "}
                  <span className="text-ink">Connect account</span> in Browser Sessions, or use the manual recording
                  workflow.
                </Notice>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader
                title="Network access"
                description="These controls trade convenience for tighter containment."
              />
              <div className="divide-y divide-border px-4 sm:px-5">
                <Switch
                  checked={form.allowPrivateNetworkSpecs}
                  onChange={(next) => patch("allowPrivateNetworkSpecs", next)}
                  label="Allow private network addresses for analysis"
                  description="Off by default: Relay blocks localhost, link-local, and private ranges when fetching a spec URL to reduce SSRF risk. Generated tools can still target your own local APIs by base URL."
                />
              </div>
              <div className="border-t border-border bg-elevated/25 px-4 py-3 text-[11.5px] leading-relaxed text-faint sm:px-5">
                Localhost is always allowed for the built-in demo so you can try Relay without exposing anything.
              </div>
            </Card>
          </div>

          <div className="space-y-5">
            <Card className="overflow-hidden">
              <CardHeader title="Storage" description="Where everything lives." />
              <div className="space-y-3 p-4">
                {system ? (
                  <>
                    <PathRow label="Relay home" value={system.relayHome} />
                    <PathRow label="Database" value={system.database} />
                    <PathRow label="Projects" value={system.projectsDirectory} />
                    <PathRow label="Browser profiles" value={system.profilesDirectory} />
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      icon={<FolderOpen size={12} />}
                      onClick={() =>
                        api.openDataFolder().catch((error: unknown) =>
                          toast.error("Could not open the folder", error instanceof ApiError ? error.message : undefined),
                        )
                      }
                    >
                      Open data folder
                    </Button>
                  </>
                ) : (
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                  </div>
                )}
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader title="This machine" />
              <div className="space-y-2 p-4 text-[12px]">
                <Row label="Relay" value={system?.version ?? "—"} mono />
                <Row label="Node.js" value={system?.node ?? "—"} mono />
                <Row label="Platform" value={system ? `${system.platform} · ${system.arch}` : "—"} mono />
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader title="Security notes" />
              <div className="space-y-2.5 p-4 text-[11.5px] leading-relaxed text-muted">
                <p className="flex gap-2">
                  <ShieldAlert size={13} className="mt-0.5 shrink-0 text-faint" />
                  Credentials are encrypted with AES-256-GCM. The key lives at{" "}
                  <span className="font-mono text-[10.5px] text-ink">~/.relay/secret.key</span>.
                </p>
                <p className="flex gap-2">
                  <Database size={13} className="mt-0.5 shrink-0 text-faint" />
                  Relay never sends data to a hosted service. Generated servers talk directly to the target you choose.
                </p>
                <p className="flex gap-2">
                  <FolderCog size={13} className="mt-0.5 shrink-0 text-faint" />
                  Deleting a project removes its folder. Export a ZIP first if you want to keep a copy.
                </p>
              </div>
            </Card>

            <Card className="overflow-hidden border-danger/25">
              <CardHeader
                title="Danger zone"
                description="Destructive actions. Each requires a typed confirmation."
                actions={<Badge tone="danger">irreversible</Badge>}
              />
              <div className="space-y-2 p-4">
                <DangerRow
                  icon={<HardDrive size={14} />}
                  title="Clear browser sessions"
                  description="Close Chromium and delete every profile."
                  onClick={() => {
                    setTyped("");
                    setConfirmAction("sessions");
                  }}
                />
                <DangerRow
                  icon={<Trash2 size={14} />}
                  title="Delete all generated servers"
                  description="Stop processes and remove project folders."
                  onClick={() => {
                    setTyped("");
                    setConfirmAction("projects");
                  }}
                />
                <DangerRow
                  icon={<RotateCcw size={14} />}
                  title="Reset Relay entirely"
                  description="Remove servers, profiles, activity, and settings."
                  onClick={() => {
                    setTyped("");
                    setConfirmAction("reset");
                  }}
                />
              </div>
            </Card>
          </div>
        </div>
      )}

      {activeConfirm ? (
        <ConfirmDialog
          open
          onClose={() => {
            setConfirmAction(null);
            setTyped("");
          }}
          onConfirm={() => confirmAction && maintenance.mutate(confirmAction)}
          title={activeConfirm.title}
          confirmLabel={activeConfirm.label}
          destructive
          loading={maintenance.isPending}
          typedConfirmation={activeConfirm.typed}
          confirmationValue={typed}
          onConfirmationChange={setTyped}
          description={
            <div className="space-y-2">
              <p>{activeConfirm.body}</p>
              <p className="flex items-start gap-1.5 rounded-[6px] border border-danger/25 bg-danger/[0.06] px-2.5 py-2 text-danger">
                <TriangleAlert size={12} className="mt-0.5 shrink-0" />
                There is no undo and Relay cannot recover deleted files.
              </p>
            </div>
          }
        />
      ) : null}
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={cn("truncate text-ink", mono && "font-mono text-[11px]")}>{value}</span>
    </div>
  );
}

function PathRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">{label}</p>
      <div className="mt-1 flex items-start gap-1.5">
        <code className="min-w-0 flex-1 break-all font-mono text-[10.5px] leading-relaxed text-muted" title={value}>
          {truncatePath(value, 46)}
        </code>
        <CopyButton value={value} size="icon" />
      </div>
    </div>
  );
}

function DangerRow({
  icon,
  title,
  description,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-[8px] border border-border bg-surface px-3 py-2.5 text-left transition-colors hover:border-danger/35 hover:bg-danger/[0.05]"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-border bg-elevated text-faint">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium text-ink">{title}</span>
        <span className="block text-[11px] text-faint">{description}</span>
      </span>
      <Trash2 size={12} className="shrink-0 text-faint" />
    </button>
  );
}
