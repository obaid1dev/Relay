import { Braces, Globe, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";

export function SourceIcon({ source, size = 15, className }: { source: string; size?: number; className?: string }) {
  const Icon: LucideIcon = source === "website" ? Globe : Braces;
  return <Icon size={size} className={className} />;
}

export function SourceLabel({ source }: { source: string }) {
  return <>{source === "website" ? "Website" : source === "openapi" ? "OpenAPI" : "API docs"}</>;
}

export function MethodBadge({ method, className }: { method: string; className?: string }) {
  const tone =
    method === "GET"
      ? "text-info border-info/25 bg-info/10"
      : method === "POST"
        ? "text-success border-success/25 bg-success/10"
        : method === "DELETE"
          ? "text-danger border-danger/25 bg-danger/10"
          : "text-warning border-warning/25 bg-warning/10";
  return (
    <span
      className={cn(
        "inline-flex h-[18px] min-w-[46px] items-center justify-center rounded-[4px] border px-1 font-mono text-[10px] font-medium tracking-wide",
        tone,
        className,
      )}
    >
      {method}
    </span>
  );
}

export function Dot({ tone = "neutral", pulse }: { tone?: "success" | "danger" | "warning" | "neutral"; pulse?: boolean }) {
  const color = {
    success: "bg-success",
    danger: "bg-danger",
    warning: "bg-warning",
    neutral: "bg-[color:var(--text-3)]",
  }[tone];
  return (
    <span className="relative flex h-1.5 w-1.5 shrink-0">
      <span className={cn("h-1.5 w-1.5 rounded-full", color)} />
      {pulse ? <span className={cn("absolute h-1.5 w-1.5 animate-ping rounded-full opacity-60", color)} /> : null}
    </span>
  );
}
