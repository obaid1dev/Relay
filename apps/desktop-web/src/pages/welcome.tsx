import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Boxes,
  Check,
  FileJson,
  Globe,
  KeyRound,
  Lock,
  Play,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import { useUpdateSettings } from "../hooks/use-app-data";
import { useTheme } from "../hooks/use-theme";
import { cn } from "../lib/utils";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { Logo } from "../components/logo";
import { ThemeToggle } from "../components/theme-toggle";

export function WelcomePage() {
  const navigate = useNavigate();
  const update = useUpdateSettings();
  const { resolved } = useTheme();

  const enter = (to: string) => {
    window.sessionStorage.setItem("relay-welcomed", "true");
    update.mutate({ onboardingComplete: true });
    navigate(to, { replace: true });
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-bg">
      <div className="pointer-events-none absolute inset-0 dot-grid opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-[220px] left-1/2 h-[460px] w-[820px] -translate-x-1/2 rounded-full opacity-[0.16] blur-[90px]"
        style={{ background: "radial-gradient(closest-side, var(--accent), transparent)" }}
        aria-hidden="true"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-[1100px] items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <Button variant="ghost" size="sm" onClick={() => enter("/")}>
            Skip
          </Button>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-1 flex-col justify-center px-5 py-8 sm:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="page-enter max-w-[520px]">
            <Badge tone="accent" dot className="mb-4">
              Everything stays on this machine
            </Badge>
            <h1 className="text-[38px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[46px]">
              Anything into MCP.
            </h1>
            <p className="mt-4 text-[14.5px] leading-relaxed text-muted">
              Relay reads a website or an API and writes a real, standalone TypeScript MCP server. You review every
              tool, test it for real, and hand it to your assistant — no cloud, no account, no black box.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Button variant="primary" size="lg" icon={<Play size={14} />} onClick={() => enter("/create?demo=1")}>
                Try the demo API
              </Button>
              <Button variant="secondary" size="lg" iconRight={<ArrowRight size={14} />} onClick={() => enter("/create")}>
                Create from my source
              </Button>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] text-faint">
              <span className="inline-flex items-center gap-1.5">
                <Check size={11} className="text-success" /> Official MCP SDK
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={11} className="text-success" /> Real files on disk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={11} className="text-success" /> Encrypted credentials
              </span>
            </div>
          </div>

          <div className="page-enter" style={{ animationDelay: "80ms" }}>
            <div className="overflow-hidden rounded-[14px] border border-border bg-surface shadow-pop">
              <div className="flex items-center gap-2 border-b border-border bg-elevated/50 px-3.5 py-2.5">
                <span className="flex gap-1.5" aria-hidden="true">
                  <span className="h-2 w-2 rounded-full bg-[color:var(--border-strong)]" />
                  <span className="h-2 w-2 rounded-full bg-[color:var(--border-strong)]" />
                  <span className="h-2 w-2 rounded-full bg-[color:var(--border-strong)]" />
                </span>
                <span className="ml-1 font-mono text-[10.5px] text-faint">relay / generated server</span>
                <span className="ml-auto inline-flex items-center gap-1 font-mono text-[10px] text-success">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> stdio
                </span>
              </div>
              <div className="space-y-3 p-4 font-mono text-[11px] leading-[1.75] text-muted">
                <p className="text-faint">
                  <span className="text-[color:var(--accent)]">$</span> node dist/index.js
                </p>
                <p className="text-faint">[relay] acme-support · 4 tools registered</p>
                <div className="rounded-[8px] border border-border bg-[color:var(--input)] p-3">
                  <p className="text-faint">
                    → tools/call <span className="text-ink">get_order</span>
                  </p>
                  <p className="mt-1 pl-3 text-faint">{`{ "orderId": "ord_1042" }`}</p>
                  <p className="mt-2 text-faint">
                    ← <span className="text-success">200 OK</span> <span className="text-faint">· 84ms</span>
                  </p>
                  <p className="mt-1 pl-3 text-muted">{`{ "id": "ord_1042", "status": "shipped" }`}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {["get_order", "list_orders", "create_order", "search_products"].map((tool) => (
                    <span
                      key={tool}
                      className={cn(
                        "rounded-[4px] border border-border bg-elevated/60 px-1.5 py-0.5 font-mono text-[9.5px]",
                        tool === "get_order" ? "text-ink" : "text-faint",
                      )}
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-[9px] border border-border bg-surface/80 px-3 py-2.5">
              <Lock size={12} className="shrink-0 text-faint" />
              <p className="text-[11px] leading-relaxed text-faint">
                Credentials are injected at runtime and never written into generated source.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-12 grid gap-3 sm:grid-cols-3">
          {[
            {
              icon: FileJson,
              title: "OpenAPI",
              body: "Upload or paste a spec. Every operation becomes a typed tool with real parameters.",
            },
            {
              icon: Terminal,
              title: "API docs",
              body: "Point Relay at a docs URL. It parses what is actually there and never invents endpoints.",
            },
            {
              icon: Globe,
              title: "Websites",
              body: "Sign in to a real browser session, inspect the page, and automate it with Playwright.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-[11px] border border-border bg-surface/80 p-4 backdrop-blur-sm transition-colors hover:border-border-strong"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-elevated text-muted">
                <item.icon size={15} />
              </span>
              <p className="mt-2.5 text-[12.5px] font-medium text-ink">{item.title}</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-faint">{item.body}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4 text-[11px] text-faint sm:px-8">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles size={11} />
          Relay writes code you can read, keep, and commit.
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono">
          <KeyRound size={10} /> local-only · {resolved} theme
        </span>
      </footer>
    </div>
  );
}
