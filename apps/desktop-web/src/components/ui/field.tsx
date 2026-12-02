import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
  suffix,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
  suffix?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[12.5px] font-medium text-muted">
          {label}
        </label>
        {suffix ? <span className="text-[11.5px] text-faint">{suffix}</span> : null}
      </div>
      {children}
      {error ? (
        <p className="text-[12px] leading-snug text-danger">{error}</p>
      ) : hint ? (
        <p className="text-[12px] leading-snug text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const inputId = id ?? `switch-${String(label).replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <div className="min-w-0">
        <label htmlFor={inputId} className={cn("block text-[13px] font-medium text-ink", disabled && "opacity-50")}>
          {label}
        </label>
        {description ? <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      <button
        type="button"
        id={inputId}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full border transition-colors duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
          checked ? "border-accent/40 bg-accent" : "border-border-strong bg-elevated",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-[left] duration-200 ease-out",
            checked ? "left-[19px]" : "left-[2px]",
            !checked && "bg-[color:var(--text-2)]",
          )}
        />
      </button>
    </div>
  );
}
