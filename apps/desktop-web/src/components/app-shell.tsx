import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useBootstrap } from "../hooks/use-app-data";
import { useTheme } from "../hooks/use-theme";
import { cn } from "../lib/utils";
import { CommandPalette } from "./command-palette";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

const COLLAPSE_KEY = "relay-sidebar-collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "true");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { data } = useBootstrap();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const runningCount = data?.stats.runningProjects ?? 0;

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, String(collapsed));
  }, [collapsed]);

  // Adopt the server-side preference on a fresh install, then let the local toggle win.
  useEffect(() => {
    if (!data) return;
    if (localStorage.getItem("relay-theme")) return;
    if (data.settings.theme !== theme) setTheme(data.settings.theme);
    localStorage.setItem("relay-theme", data.settings.theme);
  }, [data, theme, setTheme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((current) => !current);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        navigate("/create");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // First run: send new users to the welcome screen once the app knows it's empty.
  useEffect(() => {
    const onboardingComplete = data?.settings.onboardingComplete;
    if (!data) return;
    if (onboardingComplete === false && location.pathname === "/") {
      if (window.sessionStorage.getItem("relay-welcomed") !== "true") {
        window.sessionStorage.setItem("relay-welcomed", "true");
        navigate("/welcome", { replace: true });
      }
    }
  }, [data, location.pathname, navigate]);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <div className="flex min-h-screen bg-bg">
      <div className="hidden lg:flex lg:shrink-0">
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((current) => !current)}
          runningCount={runningCount}
          onSearch={() => setPaletteOpen(true)}
        />
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-[color:var(--overlay)] animate-fade-in" onClick={closeMobile} aria-hidden="true" />
          <div className="relative h-full w-[252px] animate-[slide-in_180ms_ease-out]">
            <Sidebar collapsed={false} onToggle={closeMobile} runningCount={runningCount} onNavigate={closeMobile} onSearch={() => { closeMobile(); setPaletteOpen(true); }} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onOpenMobile={() => setMobileOpen(true)}
          onOpenSearch={() => setPaletteOpen(true)}
          runningCount={runningCount}
        />
        <main className={cn("mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-8", "max-w-[1240px]")}>{children}</main>
        <footer className="mx-auto w-full max-w-[1240px] px-4 pb-6 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-faint">
            <span>
              Relay {data?.system.version ?? ""} · Everything stays on this machine
            </span>
            <span className="font-mono">{data?.system.node ?? ""}</span>
          </div>
        </footer>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
