import { NavLink } from "react-router-dom";
import {
  Activity,
  BookOpen,
  Boxes,
  Globe,
  LayoutDashboard,
  Plus,
  Settings,
  PanelLeftClose,
  PanelLeft,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Logo } from "./logo";
import { Kbd } from "./ui/empty-state";

const nav = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/mcps", label: "My MCPs", icon: Boxes },
  { to: "/create", label: "Create MCP", icon: Plus },
  { to: "/sessions", label: "Browser sessions", icon: Globe },
  { to: "/activity", label: "Activity", icon: Activity },
];

const secondary = [
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/docs", label: "Docs", icon: BookOpen },
];

function NavItem({
  to,
  label,
  icon: Icon,
  end,
  collapsed,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "group relative flex items-center gap-2.5 rounded-[7px] px-2 py-[7px] text-[13px] font-medium transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          isActive ? "bg-active text-ink" : "text-muted hover:bg-hover hover:text-ink",
          collapsed && "justify-center px-0",
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              "absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-accent transition-opacity",
              isActive ? "opacity-100" : "opacity-0",
            )}
          />
          <Icon size={16} strokeWidth={isActive ? 2.1 : 1.9} className={cn("shrink-0", isActive && "text-[color:var(--accent)]")} />
          {collapsed ? null : <span className="truncate">{label}</span>}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({
  collapsed,
  onToggle,
  runningCount,
  onNavigate,
  onSearch,
  className,
}: {
  collapsed: boolean;
  onToggle: () => void;
  runningCount: number;
  onNavigate?: () => void;
  onSearch?: () => void;
  className?: string;
}) {
  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-border bg-sidebar",
        collapsed ? "w-[60px]" : "w-[232px]",
        className,
      )}
    >
      <div className={cn("flex h-[52px] items-center border-b border-border px-3", collapsed ? "justify-center" : "justify-between")}>
        <Logo collapsed={collapsed} />
        {collapsed ? null : (
          <button
            type="button"
            onClick={onToggle}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-faint transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose size={15} />
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-3">
        {collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            className="mb-2 flex h-8 w-8 items-center justify-center self-center rounded-[6px] text-faint transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            aria-label="Expand sidebar"
          >
            <PanelLeft size={15} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSearch}
            className="mb-3 flex h-8 w-full items-center gap-2 rounded-[7px] border border-border bg-elevated/50 px-2.5 text-[12.5px] text-faint transition-colors hover:border-border-strong hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="flex-1 text-left">Search…</span>
            <Kbd>Ctrl K</Kbd>
          </button>
        )}

        <nav className="flex flex-col gap-0.5" aria-label="Primary">
          {nav.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </nav>

        <div className="mt-auto pt-4">
          {collapsed ? <div className="mx-2 mb-2 h-px bg-border" /> : (
            <p className="mb-1.5 px-2 text-[10.5px] font-medium uppercase tracking-[0.1em] text-faint">App</p>
          )}
          <nav className="flex flex-col gap-0.5" aria-label="Secondary">
            {secondary.map((item) => (
              <NavItem key={item.to} {...item} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </nav>
        </div>
      </div>

      <div className="border-t border-border p-2">
        <div
          className={cn(
            "rounded-[8px] border border-border bg-elevated/50",
            collapsed ? "flex justify-center p-2" : "px-2.5 py-2",
          )}
          title={`${runningCount} server${runningCount === 1 ? "" : "s"} running`}
        >
          <div className={cn("flex items-center gap-2", collapsed && "justify-center")}>
            <span className="relative flex h-1.5 w-1.5">
              <span
                className={cn(
                  "inline-flex h-1.5 w-1.5 rounded-full",
                  runningCount > 0 ? "bg-success" : "bg-[color:var(--text-3)]",
                )}
              />
              {runningCount > 0 ? (
                <span className="absolute inline-flex h-1.5 w-1.5 animate-ping rounded-full bg-success opacity-60" />
              ) : null}
            </span>
            {collapsed ? null : (
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-medium text-ink">
                  {runningCount > 0 ? `${runningCount} running` : "All stopped"}
                </p>
                <p className="text-[10.5px] text-faint">Local · 127.0.0.1</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
