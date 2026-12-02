import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Boxes,
  CircleAlert,
  Filter,
  Loader2,
  Play,
  Plus,
  Search,
  Square,
  Wrench,
} from "lucide-react";
import type { RelayProject } from "@relay/shared";
import { api, ApiError } from "../lib/api";
import { queryKeys, useProjects } from "../hooks/use-app-data";
import { useToast } from "../hooks/use-toast";
import { cn, timeAgo } from "../lib/utils";
import { Badge, StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Card, PageHeader } from "../components/ui/card";
import { EmptyState, Skeleton } from "../components/ui/empty-state";
import { SourceIcon, SourceLabel } from "../components/domain-bits";
import { Tabs } from "../components/ui/tabs";

type SourceFilter = "all" | "api" | "openapi" | "website";
type StatusFilter = "all" | "running" | "ready" | "error";

function ProjectCard({ project }: { project: RelayProject }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const running = project.status === "running";

  const toggle = useMutation({
    mutationFn: () => (running ? api.projects.stop(project.id) : api.projects.start(project.id)),
    onSuccess: () => {
      toast.success(running ? "Server stopped" : "Server started", project.name);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    },
    onError: (error: unknown) => {
      toast.error(
        running ? "Could not stop the server" : "Could not start the server",
        error instanceof ApiError ? error.message : "Check the server logs for details.",
      );
    },
  });

  const errorState = project.status === "error";

  return (
    <Card className="group flex flex-col" interactive>
      <div className="flex items-start gap-3 p-4 pb-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-border bg-elevated text-muted">
          <SourceIcon source={project.sourceType} size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link
              to={`/mcps/${project.id}`}
              className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-ink hover:underline hover:decoration-border-strong hover:underline-offset-4"
            >
              {project.name}
            </Link>
            <StatusBadge status={project.status} />
          </div>
          <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted">
            {project.description || "No description."}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pb-3 text-[11.5px] text-faint">
        <span className="inline-flex items-center gap-1">
          <SourceLabel source={project.sourceType} />
          {project.sourceUrl ? <span className="max-w-[18ch] truncate font-mono text-[10.5px]">· {project.sourceUrl}</span> : null}
        </span>
        <span className="inline-flex items-center gap-1">
          <Wrench size={11} /> {project.enabledToolCount}/{project.toolCount} tools
        </span>
        <span>updated {timeAgo(project.updatedAt)}</span>
      </div>

      {errorState ? (
        <div className="mx-4 mb-3 flex items-center gap-2 rounded-[7px] border border-danger/25 bg-danger/5 px-2.5 py-1.5 text-[11.5px] text-danger">
          <CircleAlert size={12} /> Build or runtime error — open the server to inspect logs.
        </div>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border bg-elevated/25 px-3 py-2">
        <Link to={`/mcps/${project.id}`}>
          <Button variant="ghost" size="sm" iconRight={<ArrowUpRight size={13} />}>
            Open
          </Button>
        </Link>
        <div className="flex items-center gap-1.5">
          {project.lastTestStatus ? (
            <Badge tone={project.lastTestStatus === "success" ? "success" : "danger"} mono>
              {project.lastTestStatus === "success" ? "test ok" : "test failed"}
            </Badge>
          ) : null}
          <Button
            variant={running ? "danger" : "secondary"}
            size="sm"
            onClick={() => toggle.mutate()}
            loading={toggle.isPending}
            icon={running ? <Square size={11} /> : <Play size={12} />}
          >
            {running ? "Stop" : "Start"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function ProjectsPage() {
  const { data, isLoading, error } = useProjects();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");

  const projects = data?.projects ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (source !== "all" && project.sourceType !== source) return false;
      if (status === "running" && project.status !== "running") return false;
      if (status === "ready" && project.status !== "ready") return false;
      if (status === "error" && project.status !== "error") return false;
      if (!q) return true;
      return (
        project.name.toLowerCase().includes(q) ||
        project.description.toLowerCase().includes(q) ||
        project.slug.toLowerCase().includes(q) ||
        (project.sourceUrl ?? "").toLowerCase().includes(q)
      );
    });
  }, [projects, search, source, status]);

  const counts = {
    all: projects.length,
    api: projects.filter((p) => p.sourceType === "api").length,
    openapi: projects.filter((p) => p.sourceType === "openapi").length,
    website: projects.filter((p) => p.sourceType === "website").length,
  };

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        title="My MCPs"
        description="Every server here is a real project folder on disk with its own dependencies, build output, and connection config."
        actions={
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => navigate("/create")}>
            Create MCP
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={source}
          onChange={setSource}
          items={[
            { value: "all", label: "All", count: counts.all },
            { value: "api", label: "API", count: counts.api },
            { value: "openapi", label: "OpenAPI", count: counts.openapi },
            { value: "website", label: "Website", count: counts.website },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-[240px]">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search servers…"
              icon={<Search size={13} />}
              className="h-8 text-[12.5px]"
              aria-label="Search servers"
            />
          </div>
          <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-border bg-elevated/60 p-0.5">
            <Filter size={12} className="ml-1.5 mr-0.5 text-faint" />
            {(["all", "running", "ready", "error"] as StatusFilter[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatus(value)}
                className={cn(
                  "h-7 rounded-[6px] px-2 text-[11.5px] font-medium capitalize transition-colors",
                  status === value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <EmptyState
          icon={<CircleAlert size={18} />}
          title="Could not load MCP servers"
          description={error instanceof Error ? error.message : "The backend is not reachable."}
        />
      ) : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="rounded-[12px] border border-border bg-surface p-4">
              <div className="flex gap-3">
                <Skeleton className="h-9 w-9" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
              <Skeleton className="mt-4 h-8 w-full" />
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<Boxes size={18} />}
          title="No MCP servers yet"
          description="Import an OpenAPI document, point Relay at an API reference, or teach it a website. It writes and builds the server for you."
          actions={
            <>
              <Button variant="primary" icon={<Plus size={14} />} onClick={() => navigate("/create")}>
                Create your first MCP
              </Button>
              <Button variant="secondary" onClick={() => navigate("/create?demo=1")}>
                Try the demo
              </Button>
            </>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={18} />}
          title="No servers match those filters"
          description="Try a different search term, source, or status."
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch("");
                setSource("all");
                setStatus("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
          <button
            type="button"
            onClick={() => navigate("/create")}
            className="group flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-border bg-surface/30 text-faint transition-colors hover:border-border-strong hover:bg-surface hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-elevated transition-colors group-hover:border-accent/30 group-hover:text-[color:var(--accent)]">
              <Plus size={16} />
            </span>
            <span className="text-[12.5px] font-medium">New MCP server</span>
            <span className="text-[11px]">Website, API docs, or OpenAPI</span>
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 text-[12px] text-faint">
          <Loader2 size={12} className="animate-spin" /> Loading local projects…
        </div>
      ) : null}
    </div>
  );
}
