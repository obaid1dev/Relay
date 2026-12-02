import { cn } from "../lib/utils";

export function RelayMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="11" height="11" rx="3" fill="currentColor" opacity="0.32" />
      <rect x="10.5" y="10.5" width="11" height="11" rx="3" fill="currentColor" />
      <path d="M8 13.5h3.5V17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
    </svg>
  );
}

export function Logo({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-accent/30 bg-accent-soft text-[color:var(--accent)]">
        <RelayMark size={17} />
      </span>
      {collapsed ? null : (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-ink">Relay</span>
          <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">local</span>
        </span>
      )}
    </div>
  );
}
