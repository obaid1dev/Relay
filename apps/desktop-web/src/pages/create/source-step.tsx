import { Braces, FileJson, Globe } from "lucide-react";
import type { SourceType } from "@relay/shared";
import { cn } from "../../lib/utils";
import { Notice } from "../../components/ui/card";

const sources: Array<{
  value: SourceType;
  icon: typeof Globe;
  title: string;
  description: string;
  bullets: string[];
  tag?: string;
}> = [
  {
    value: "website",
    icon: Globe,
    title: "A website",
    description: "Sign in once in a managed Chromium profile, then pick actions Relay can replay.",
    bullets: ["Real Playwright automation", "Credentials stay in the profile", "Best for logged-in tools"],
  },
  {
    value: "openapi",
    icon: FileJson,
    title: "OpenAPI document",
    description: "Upload a JSON or YAML specification, or paste a URL. The most reliable source.",
    bullets: ["Full endpoint and schema parsing", "Local $ref resolution", "Recommended"],
    tag: "Recommended",
  },
  {
    value: "api",
    icon: Braces,
    title: "API documentation",
    description: "Point Relay at a documentation page. It looks for a real OpenAPI document and is honest when there isn’t one.",
    bullets: ["Reads the page safely", "Manual endpoint builder fallback", "Never invents endpoints"],
  },
];

export function SourceStep({
  value,
  onChange,
}: {
  value: SourceType;
  onChange: (value: SourceType) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-3">
        {sources.map((source) => {
          const active = value === source.value;
          return (
            <button
              key={source.value}
              type="button"
              onClick={() => onChange(source.value)}
              aria-pressed={active}
              className={cn(
                "group relative flex flex-col items-start rounded-[12px] border p-4 text-left transition-[border-color,background-color,transform] duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                active
                  ? "border-accent/50 bg-accent-soft"
                  : "border-border bg-surface hover:-translate-y-px hover:border-border-strong hover:bg-hover",
              )}
            >
              <div className="flex w-full items-start justify-between">
                <span
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-[9px] border",
                    active
                      ? "border-accent/30 bg-surface text-[color:var(--accent)]"
                      : "border-border bg-elevated text-muted",
                  )}
                >
                  <source.icon size={17} />
                </span>
                {source.tag ? (
                  <span className="rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                    {source.tag}
                  </span>
                ) : null}
              </div>
              <h3 className="mt-3 text-[13.5px] font-semibold tracking-[-0.01em] text-ink">{source.title}</h3>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">{source.description}</p>
              <ul className="mt-3 space-y-1">
                {source.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-1.5 text-[11.5px] text-faint">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[color:var(--border-strong)]" />
                    {bullet}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <Notice tone="info" title="What Relay will actually build">
        A standalone TypeScript server using the official MCP SDK over stdio, with its own package.json, source, build
        output, and README. Secrets are injected as environment variables at runtime — never written into the generated
        code.
      </Notice>
    </div>
  );
}
