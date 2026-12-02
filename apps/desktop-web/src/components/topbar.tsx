import { Link, useLocation } from "react-router-dom";
import { Menu, Plus, Search } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";

const labels: Array<{ match: RegExp; section: string; label: string }> = [
  { match: /^\/$/, section: "Workspace", label: "Overview" },
  { match: /^\/mcps\/[^/]+$/, section: "Workspace", label: "MCP server" },
  { match: /^\/mcps$/, section: "Workspace", label: "My MCPs" },
  { match: /^\/create$/, section: "Workspace", label: "Create MCP" },
  { match: /^\/sessions$/, section: "Browser", label: "Browser sessions" },
  { match: /^\/activity$/, section: "Workspace", label: "Activity" },
  { match: /^\/settings$/, section: "App", label: "Settings" },
  { match: /^\/docs$/, section: "App", label: "Docs" },
  { match: /^\/welcome$/, section: "Welcome", label: "Get started" },
];

export function Topbar({
  onOpenMobile,
  onOpenSearch,
  runningCount,
}: {
  onOpenMobile: () => void;
  onOpenSearch: () => void;
  runningCount: number;
}) {
  const location = useLocation();
  const current = labels.find((entry) => entry.match.test(location.pathname)) ?? {
    section: "Relay",
    label: "Not found",
  };

  return (
    <header className="sticky top-0 z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onOpenMobile}
        className="-ml-1 flex h-8 w-8 items-center justify-center rounded-[7px] text-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu size={17} />
      </button>

      <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
        <span className="hidden text-faint sm:inline">{current.section}</span>
        <span className="hidden text-[color:var(--border-strong)] sm:inline">/</span>
        <span className="truncate font-medium text-ink">{current.label}</span>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <span
          className={cn(
            "mr-1 hidden items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium sm:inline-flex",
            runningCount > 0
              ? "border-success/25 bg-success/10 text-success"
              : "border-border bg-elevated/60 text-faint",
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", runningCount > 0 ? "bg-success" : "bg-[color:var(--text-3)]")} />
          {runningCount > 0 ? `${runningCount} running` : "Local only"}
        </span>

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex h-8 items-center gap-1.5 rounded-[7px] px-2 text-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          aria-label="Search (Ctrl K)"
          title="Search (Ctrl K)"
        >
          <Search size={15} />
        </button>

        <ThemeToggle compact />

        <div className="mx-1 h-4 w-px bg-border" />

        <Link to="/create">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} className="hidden sm:inline-flex">
            New MCP
          </Button>
          <Button variant="primary" size="icon" aria-label="New MCP" className="sm:hidden">
            <Plus size={15} />
          </Button>
        </Link>
      </div>
    </header>
  );
}
