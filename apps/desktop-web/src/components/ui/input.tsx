import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode;
  suffix?: ReactNode;
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, icon, suffix, invalid, ...props },
  ref,
) {
  return (
    <div className="relative flex w-full items-center">
      {icon ? (
        <span className="pointer-events-none absolute left-2.5 flex h-4 w-4 items-center justify-center text-faint">
          {icon}
        </span>
      ) : null}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-9 w-full rounded-[8px] border border-border bg-input px-3 text-[13.5px] text-ink placeholder:text-faint",
          "transition-[border-color,box-shadow] duration-150 hover:border-border-strong",
          "focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/[0.12]",
          "disabled:cursor-not-allowed disabled:opacity-60",
          icon && "pl-8",
          suffix && "pr-10",
          invalid && "border-danger/70 focus:border-danger focus:ring-danger/12",
          className,
        )}
        {...props}
      />
      {suffix ? <span className="absolute right-2 flex items-center">{suffix}</span> : null}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "w-full resize-y rounded-[8px] border border-border bg-input px-3 py-2 text-[13.5px] leading-relaxed text-ink placeholder:text-faint",
          "transition-[border-color,box-shadow] duration-150 hover:border-border-strong",
          "focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/[0.12]",
          "disabled:cursor-not-allowed disabled:opacity-60",
          invalid && "border-danger/70",
          className,
        )}
        {...props}
      />
    );
  },
);

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, invalid, ...props },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-9 w-full appearance-none rounded-[8px] border border-border bg-input pl-3 pr-8 text-[13.5px] text-ink",
          "transition-[border-color,box-shadow] duration-150 hover:border-border-strong",
          "focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/[0.12]",
          "disabled:cursor-not-allowed disabled:opacity-60",
          invalid && "border-danger/70",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <svg
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
});
