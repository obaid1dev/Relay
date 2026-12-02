import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

const tones: Record<Tone, string> = {
  neutral: "border-border bg-elevated text-muted",
  accent: "border-accent/25 bg-accent-soft text-[color:var(--accent)]",
  success: "border-success/25 bg-success/10 text-success",
  warning: "border-warning/25 bg-warning/10 text-warning",
  danger: "border-danger/25 bg-danger/10 text-danger",
  info: "border-info/25 bg-info/10 text-info",
};

export function Badge({
  children,
  tone = "neutral",
  className,
  dot,
  mono,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  dot?: boolean;
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-[16px]",
        tones[tone],
        mono && "font-mono text-[10.5px] tracking-tight",
        className,
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

const statusTone: Record<string, Tone> = {
  running: "success",
  ready: "neutral",
  installing: "info",
  draft: "neutral",
  stopped: "neutral",
  error: "danger",
  open: "success",
  closed: "neutral",
  success: "success",
  warning: "warning",
  info: "info",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = statusTone[status] ?? "neutral";
  const pulsing = status === "running" || status === "installing";
  return (
    <Badge tone={tone} dot={status === "running" || status === "open" || status === "error"}>
      <span className={cn("capitalize", pulsing && "inline-flex items-center gap-1.5")}>{label ?? status}</span>
    </Badge>
  );
}
