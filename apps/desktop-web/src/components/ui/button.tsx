import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
type Size = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-[color:var(--accent-contrast)] border border-transparent hover:bg-[color:var(--accent-hover)] active:translate-y-px shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]",
  secondary:
    "bg-elevated text-ink border border-border hover:border-border-strong hover:bg-hover active:translate-y-px",
  ghost: "bg-transparent text-muted border border-transparent hover:bg-hover hover:text-ink",
  danger:
    "bg-danger/10 text-danger border border-danger/30 hover:bg-danger/15 hover:border-danger/45 active:translate-y-px",
  quiet: "bg-transparent text-muted border border-transparent hover:text-ink hover:bg-hover",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12.5px] gap-1.5 rounded-[7px]",
  md: "h-9 px-3.5 text-[13px] gap-2 rounded-[8px]",
  lg: "h-10 px-4 text-[13.5px] gap-2 rounded-[9px]",
  icon: "h-8 w-8 justify-center rounded-[7px]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "secondary", size = "md", loading, icon, iconRight, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        "disabled:pointer-events-none disabled:opacity-45",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
      {!loading && iconRight}
    </button>
  );
});
