import { Link } from "react-router-dom";
import {
  Activity as ActivityIcon,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Check,
  Circle,
  FolderOpen,
  Globe,
  Plus,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from "lucide-react";
import { useBootstrap } from "../hooks/use-app-data";
import { cn, timeAgo } from "../lib/utils";
import { Badge, StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardHeader, PageHeader, Notice } from "../components/ui/card";
import { EmptyState, Skeleton } from "../components/ui/empty-state";
import { SourceIcon, SourceLabel } from "../components/domain-bits";
import { ActivityList } from "../components/activity-list";

function Metric({
  label,
  value,
  sub,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof Boxes;
  accent?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] font-medium uppercase tracking-[0.07em] text-faint">{label}</span>
        <Icon size={14} className={accent ? "text-[color:var(--accent)]" : "text-faint"} />
      </div>
      <div>
        <p className="font-mono text-[24px] font-medium leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</p>
        {sub ? <p className="mt-1.5 text-[11.5px] text-muted">{sub}</p> : null}
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { data, isLoading, error } = useBootstrap();
  const projects = data?.projects ?? [];
  const sessions = data?.sessions ?? [];
  const stats = data?.stats;
  const hasProjects = (stats?.totalProjects ?? 0) > 0;
  const successRate =
    stats && stats.toolCalls > 0 ? Math.round((stats.successfulCalls / stats.toolCalls) * 100) : null;

  const steps = [
    { label: "Create a browser session", done: sessions.length > 0, to: "/sessions" },
    { label: "Generate an MCP server", done: hasProjects, to: "/create" },
    { label: "Call a tool", done: (stats?.toolCalls ?? 0) > 0, to: projects[0] ? `/mcps/${projects[0].id}` : "/create" },
  ];
  const completed = steps.filter((step) => step.done).length;

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">
            <span className="h-1 w-1 rounded-full bg-[color:var(--accent)]" />
            Workspace
          </span>
        }
        title="Overview"
        description="Turn any website or API into a local MCP server your assistant can use. Everything runs on this machine."
        actions={
          <>
            <Link to="/sessions">
              <Button variant="secondary" size="md" icon={<Globe size={14} />}>
                Browser sessions
              </Button>
            </Link>
            <Link to="/create">
              <Button variant="primary" size="md" icon={<Plus size={14} />}>
                Create MCP
              </Button>
            </Link>
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="Relay's backend is not reachable">
          {error instanceof Error ? error.message : "Start the backend with npm run dev, then refresh."}
        </Notice>
      ) : null}

      <div className="overflow-hidden rounded-[12px] border border-border bg-surface shadow-card">
        <div className="grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4 sm:divide-y-0">
          {isLoading || !stats ? (
            <>
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="px-5 py-4">
                  <Skeleton className="mb-4 h-3 w-20" />
                  <Skeleton className="h-6 w-12" />
                </div>
              ))}
            </>
          ) : (
            <>
              <Metric label="Servers" value={String(stats.totalProjects)} sub={`${projects.filter((p) => p.status === "running").length} running now`} icon={Boxes} />
              <Metric label="Tools" value={String(stats.totalTools)} sub={`${stats.enabledTools ?? stats.totalTools} enabled`} icon={Wrench} />
              <Metric label="Tool calls" value={String(stats.toolCalls)} sub={successRate === null ? "No calls yet" : `${successRate}% succeeded`} icon={Zap} accent />
              <Metric
                label="Sessions"
                value={String(sessions.length)}
                sub={`${sessions.filter((session) => session.status === "open").length} open`}
                icon={Globe}
              />
            </>
          )}
        </div>
      </div>

      {!isLoading && !hasProjects ? (
        <div className="relative overflow-hidden rounded-[12px] border border-border bg-surface shadow-card">
          <div className="dot-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
          <div className="relative grid gap-8 p-6 lg:grid-cols-[1.15fr_1fr] lg:p-8">
            <div className="max-w-[46ch]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-[color:var(--accent)]">
                <Sparkles size={11} /> Start here
              </span>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink">
                Give your assistant hands.
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                Relay reads a website or an API document, writes a real TypeScript MCP server, builds it, and
                registers it locally. No hosted service, no model keys, no mock data.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Link to="/create?demo=1">
                  <Button variant="primary" icon={<Zap size={14} />}>
                    Try the demo API
                  </Button>
                </Link>
                <Link to="/create">
                  <Button variant="secondary" icon={<Plus size={14} />}>
                    Start from scratch
                  </Button>
                </Link>
              </div>
              <p className="mt-3 font-mono text-[10.5px] text-faint">
                The demo runs against a local API inside Relay — nothing leaves the machine.
              </p>
            </div>

            <div className="rounded-[10px] border border-border bg-elevated/40 p-1.5">
              {steps.map((step, index) => (
                <Link
                  key={step.label}
                  to={step.to}
                  className="group flex items-center gap-3 rounded-[7px] px-3 py-2.5 transition-colors hover:bg-hover"
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10.5px]",
                      step.done
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-border bg-surface text-faint",
                    )}
                  >
                    {step.done ? <Check size={12} /> : index + 1}
                  </span>
                  <span className={cn("flex-1 text-[12.5px]", step.done ? "text-muted line-through decoration-border" : "text-ink")}>
                    {step.label}
                  </span>
                  <ArrowRight size={13} className="text-faint transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
              <div className="flex items-center justify-between px-3 pb-1.5 pt-2">
                <span className="text-[10.5px] text-faint">{completed} of 3 complete</span>
                <span className="h-1 w-20 overflow-hidden rounded-full bg-border">
                  <span className="block h-full rounded-full bg-accent transition-all" style={{ width: `${(completed / 3) * 100}%` }} />
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <Card className="overflow-hidden">
          <CardHeader
            title="MCP servers"
            description={hasProjects ? "Recently updated on this machine." : "Nothing generated yet."}
            actions={
              <Link to="/mcps" className="text-[12px] font-medium text-muted transition-colors hover:text-ink">
                View all <ArrowRight size={12} className="ml-0.5 inline" />
              </Link>
            }
          />
          {isLoading ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-14 w-full" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <EmptyState
              bordered={false}
              icon={<Boxes size={18} />}
              title="No MCP servers yet"
              description="Generate your first server from an OpenAPI document, an API reference page, or a website."
              actions={
                <Link to="/create">
                  <Button variant="primary" size="sm" icon={<Plus size={13} />}>
                    Create MCP
                  </Button>
                </Link>
              }
            />
          ) : (
            <div>
              {projects.slice(0, 5).map((project, index) => (
                <Link
                  key={project.id}
                  to={`/mcps/${project.id}`}
                  className={cn(
                    "group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover",
                    index > 0 && "border-t border-border",
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-border bg-elevated text-muted">
                    <SourceIcon source={project.sourceType} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[13px] font-medium text-ink">{project.name}</p>
                      {project.status === "running" ? <StatusBadge status="running" /> : null}
                    </div>
                    <p className="truncate text-[11.5px] text-faint">
                      <SourceLabel source={project.sourceType} /> · {project.toolCount} tools ·{" "}
                      {project.lastTestedAt ? `tested ${timeAgo(project.lastTestedAt)}` : "not tested"}
                    </p>
                  </div>
                  <span className="hidden font-mono text-[10.5px] text-faint sm:block">{project.slug}</span>
                  <ArrowUpRight size={14} className="text-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardHeader
              title="Activity"
              description="What Relay has done lately."
              actions={
                <Link to="/activity" className="text-[12px] font-medium text-muted transition-colors hover:text-ink">
                  All
                </Link>
              }
            />
            {isLoading ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} className="h-10 w-full" />
                ))}
              </div>
            ) : (stats?.recentActivity.length ?? 0) === 0 ? (
              <div className="px-4 py-10 text-center">
                <ActivityIcon size={18} className="mx-auto mb-2 text-faint" />
                <p className="text-[12.5px] text-muted">Activity appears here as you generate and run servers.</p>
              </div>
            ) : (
              <div className="px-1.5 py-1.5">
                <ActivityList events={stats!.recentActivity.slice(0, 6)} dense />
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="This machine" description="Where Relay keeps its data." />
            <div className="space-y-3 p-4 text-[12px]">
              <div className="flex items-start gap-2.5">
                <FolderOpen size={13} className="mt-0.5 shrink-0 text-faint" />
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-faint">Data root</p>
                  <p className="truncate font-mono text-[11px] text-muted" title={data?.system.relayHome}>
                    {data?.system.relayHome ?? "—"}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Terminal size={13} className="mt-0.5 shrink-0 text-faint" />
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-faint">Runtime</p>
                  <p className="font-mono text-[11px] text-muted">
                    Node {data?.system.node.replace(/^v/, "") ?? "—"} · {data?.system.platform ?? ""}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge tone="neutral" dot>
                  Local only
                </Badge>
                <Badge tone="neutral">stdio transport</Badge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
