import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity as ActivityIcon, ChevronLeft, ChevronRight, Search, Trash2, X } from "lucide-react";
import type { ActivityEvent } from "@relay/shared";
import { api, ApiError } from "../lib/api";
import { queryKeys, useProjects } from "../hooks/use-app-data";
import { useDebouncedValue } from "../hooks/use-utils";
import { useToast } from "../hooks/use-toast";
import { cn } from "../lib/utils";
import { Button } from "../components/ui/button";
import { Card, PageHeader } from "../components/ui/card";
import { EmptyState, Skeleton } from "../components/ui/empty-state";
import { Input, Select } from "../components/ui/input";
import { Tabs } from "../components/ui/tabs";
import { ConfirmDialog } from "../components/ui/dialog";
import { ActivityItem } from "../components/activity-list";

const PAGE_SIZE = 40;

const typeOptions = [
  "project.created",
  "project.updated",
  "project.deleted",
  "server.started",
  "server.stopped",
  "server.crashed",
  "tool.executed",
  "tool.failed",
  "browser.session",
  "browser.inspected",
  "settings.updated",
  "security.action",
  "generation",
  "error",
];

function dayKey(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

export function ActivityPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: projectsData } = useProjects();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState<"all" | "info" | "success" | "warning" | "error">("all");
  const [projectId, setProjectId] = useState("");
  const [page, setPage] = useState(0);
  const [clearOpen, setClearOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(search, 250);
  const filters = {
    search: debouncedSearch || undefined,
    type: type || undefined,
    status: status === "all" ? undefined : status,
    projectId: projectId || undefined,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.activity(filters),
    queryFn: () => api.activity(filters),
    placeholderData: (previous) => previous,
    refetchInterval: 15_000,
  });

  const clear = useMutation({
    mutationFn: () => api.clearActivity(),
    onSuccess: () => {
      setClearOpen(false);
      toast.success("Activity cleared");
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
    },
    onError: (error: unknown) => toast.error("Could not clear activity", error instanceof ApiError ? error.message : undefined),
  });

  const events = data?.events ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const grouped = useMemo(() => {
    const groups: Array<{ label: string; events: ActivityEvent[] }> = [];
    for (const event of events) {
      const label = dayKey(event.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.events.push(event);
      else groups.push({ label, events: [event] });
    }
    return groups;
  }, [events]);

  const activeFilters = Boolean(debouncedSearch || type || status !== "all" || projectId);

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        title="Activity"
        description="A local record of generations, server lifecycle, tool calls, browser sessions, and destructive actions."
        actions={
          <Button
            variant="secondary"
            icon={<Trash2 size={13} />}
            onClick={() => setClearOpen(true)}
            disabled={total === 0}
          >
            Clear log
          </Button>
        }
      />

      <div className="flex flex-col gap-3">
        <Tabs
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(0);
          }}
          items={[
            { value: "all", label: "Everything" },
            { value: "success", label: "Success" },
            { value: "info", label: "Info" },
            { value: "warning", label: "Warnings" },
            { value: "error", label: "Errors" },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-[260px]">
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              placeholder="Search titles and messages…"
              icon={<Search size={13} />}
              className="h-8 text-[12.5px]"
              aria-label="Search activity"
            />
          </div>
          <Select
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setPage(0);
            }}
            className="h-8 w-[180px] text-[12.5px]"
            aria-label="Activity type"
          >
            <option value="">All event types</option>
            {typeOptions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Select
            value={projectId}
            onChange={(event) => {
              setProjectId(event.target.value);
              setPage(0);
            }}
            className="h-8 w-[190px] text-[12.5px]"
            aria-label="Project"
          >
            <option value="">All MCP servers</option>
            {(projectsData?.projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          {activeFilters ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<X size={12} />}
              onClick={() => {
                setSearch("");
                setType("");
                setStatus("all");
                setProjectId("");
                setPage(0);
              }}
            >
              Clear filters
            </Button>
          ) : null}
          <span className="ml-auto font-mono text-[10.5px] text-faint">
            {isFetching && !isLoading ? "refreshing · " : ""}
            {total} event{total === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {isLoading ? (
        <Card className="divide-y divide-border">
          {[0, 1, 2, 3, 4].map((index) => (
            <div key={index} className="flex items-center gap-3 p-3.5">
              <Skeleton className="h-6 w-6 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-2.5 w-1/3" />
              </div>
            </div>
          ))}
        </Card>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<ActivityIcon size={18} />}
          title={activeFilters ? "No events match those filters" : "No activity yet"}
          description={
            activeFilters
              ? "Try a broader search or clear the filters."
              : "Generate a server or run a tool and the full history will appear here."
          }
          actions={
            activeFilters ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setType("");
                  setStatus("all");
                  setProjectId("");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => (
            <section key={group.label}>
              <div className="mb-2 flex items-center gap-3">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{group.label}</h2>
                <span className="h-px flex-1 bg-border" />
                <span className="font-mono text-[10px] text-faint">{group.events.length}</span>
              </div>
              <Card className={cn("overflow-hidden py-1")}>
                {group.events.map((event) => (
                  <ActivityItem key={event.id} event={event} connected />
                ))}
              </Card>
            </section>
          ))}

          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <span className="font-mono text-[10.5px] text-faint">
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ChevronLeft size={12} />}
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  iconRight={<ChevronRight size={12} />}
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={() => clear.mutate()}
        title="Clear the activity log?"
        confirmLabel="Clear activity"
        destructive
        loading={clear.isPending}
        description="This deletes every recorded event from Relay's local database. Generated servers, browser sessions, and settings are not affected. This cannot be undone."
      />
    </div>
  );
}
