import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export function Card({
  children,
  className,
  interactive,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
  as?: "div" | "section" | "article";
}) {
  return (
    <Tag
      className={cn(
        "rounded-[12px] border border-border bg-surface shadow-card",
        interactive && "transition-[border-color,background-color] duration-150 hover:border-border-strong",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  eyebrow?: ReactNode;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 border-b border-border px-5 py-4", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{eyebrow}</p>
        ) : null}
        <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-4", className)}>
      <div className="min-w-0 max-w-[62ch]">
        {eyebrow ? <div className="mb-1.5">{eyebrow}</div> : null}
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
        {description ? <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-border", className)} />;
}

export function Notice({
  tone = "neutral",
  icon,
  title,
  children,
  className,
  actions,
}: {
  tone?: "neutral" | "info" | "warning" | "danger" | "success";
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  const toneClass = {
    neutral: "border-border bg-elevated/60 text-muted",
    info: "border-info/25 bg-info/[0.08] text-[color:var(--text)]",
    warning: "border-warning/30 bg-warning/[0.08] text-[color:var(--text)]",
    danger: "border-danger/30 bg-danger/[0.08] text-[color:var(--text)]",
    success: "border-success/30 bg-success/[0.08] text-[color:var(--text)]",
  }[tone];
  const iconClass = {
    neutral: "text-faint",
    info: "text-info",
    warning: "text-warning",
    danger: "text-danger",
    success: "text-success",
  }[tone];
  return (
    <div className={cn("flex items-start gap-3 rounded-[10px] border px-3.5 py-3", toneClass, className)}>
      {icon ? <span className={cn("mt-0.5 shrink-0", iconClass)}>{icon}</span> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="text-[12.5px] font-medium leading-5 text-ink">{title}</p> : null}
        {children ? <div className="text-[12.5px] leading-relaxed text-muted">{children}</div> : null}
      </div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}
