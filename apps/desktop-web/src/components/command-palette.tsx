import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Boxes,
  CornerDownLeft,
  Globe,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import { useBootstrap } from "../hooks/use-app-data";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";

const pages = [
  { to: "/", label: "Overview", icon: LayoutDashboard, keywords: "home dashboard stats" },
  { to: "/mcps", label: "My MCPs", icon: Boxes, keywords: "servers projects tools" },
  { to: "/create", label: "Create MCP", icon: Plus, keywords: "new website api openapi wizard" },
  { to: "/sessions", label: "Browser sessions", icon: Globe, keywords: "browser chromium profiles login" },
  { to: "/activity", label: "Activity", icon: Activity, keywords: "logs events history" },
  { to: "/settings", label: "Settings", icon: Settings, keywords: "preferences theme folder data" },
  { to: "/docs", label: "Docs", icon: BookOpen, keywords: "help guide readme" },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { data } = useBootstrap();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const projectItems = (data?.projects ?? []).map((project) => ({
      id: project.id,
      to: `/mcps/${project.id}`,
      label: project.name,
      detail: `${project.toolCount} tools · ${project.sourceType}`,
      icon: Boxes,
      keywords: `${project.name} ${project.description} ${project.slug}`.toLowerCase(),
      badge: project.status,
    }));
    const pageItems = pages.map((page) => ({
      id: page.to,
      to: page.to,
      label: page.label,
      detail: "Go to page",
      icon: page.icon,
      keywords: page.keywords,
      badge: undefined as string | undefined,
    }));
    const all = [...pageItems, ...projectItems];
    if (!q) return all.slice(0, 9);
    return all.filter((item) => item.label.toLowerCase().includes(q) || item.keywords.includes(q)).slice(0, 10);
  }, [data?.projects, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
      <div className="fixed inset-0 bg-[color:var(--overlay)] backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative z-10 w-full max-w-[540px] overflow-hidden rounded-[13px] border border-border bg-surface shadow-pop animate-scale-in"
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((current) => (current + 1) % Math.max(results.length, 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) => (current - 1 + results.length) % Math.max(results.length, 1));
          } else if (event.key === "Enter" && results[activeIndex]) {
            event.preventDefault();
            go(results[activeIndex].to);
          } else if (event.key === "Escape") {
            onClose();
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-3.5">
          <Search size={15} className="text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages and MCP servers…"
            className="h-11 flex-1 bg-transparent text-[13.5px] text-ink placeholder:text-faint focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-faint hover:text-ink"
          >
            ESC
          </button>
        </div>
        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <p className="px-3 py-8 text-center text-[12.5px] text-faint">No matches for “{query}”.</p>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => go(item.to)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-2 text-left transition-colors",
                  index === activeIndex ? "bg-elevated" : "hover:bg-hover",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-border",
                    index === activeIndex ? "bg-surface text-[color:var(--accent)]" : "text-faint",
                  )}
                >
                  <item.icon size={13} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{item.label}</span>
                  <span className="block truncate text-[11px] text-faint">{item.detail}</span>
                </span>
                {item.badge ? <Badge tone="neutral">{item.badge}</Badge> : null}
                {index === activeIndex ? <CornerDownLeft size={12} className="text-faint" /> : null}
              </button>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border bg-elevated/40 px-3 py-1.5 text-[10.5px] text-faint">
          <span>Navigate with ↑ ↓ · open with ↵</span>
          <span className="inline-flex items-center gap-1">
            Jump to <ArrowRight size={10} />
          </span>
        </div>
      </div>
    </div>
  );
}
