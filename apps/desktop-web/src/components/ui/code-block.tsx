import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { cn, copyText } from "../../lib/utils";
import { Button } from "./button";

export function CopyButton({
  value,
  label = "Copy",
  className,
  size = "sm",
}: {
  value: string;
  label?: string;
  className?: string;
  size?: "sm" | "md" | "icon";
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size={size}
      className={cn("text-faint hover:text-ink", className)}
      onClick={async () => {
        await copyText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
      icon={copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
      aria-label={label}
    >
      {size === "icon" ? null : copied ? "Copied" : label}
    </Button>
  );
}

export function CodeBlock({
  code,
  language,
  className,
  actions,
  maxHeight = 360,
  wrap,
}: {
  code: string;
  language?: string;
  className?: string;
  actions?: ReactNode;
  maxHeight?: number;
  wrap?: boolean;
}) {
  return (
    <div className={cn("overflow-hidden rounded-[10px] border border-border bg-[color:var(--input)]", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border bg-elevated/50 px-3 py-1.5">
        <span className="font-mono text-[10.5px] uppercase tracking-wider text-faint">{language ?? "code"}</span>
        <div className="flex items-center gap-1">
          {actions}
          <CopyButton value={code} />
        </div>
      </div>
      <pre
        className={cn(
          "overflow-auto p-3 font-mono text-[12px] leading-[1.65] text-[color:var(--text)]",
          wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
        )}
        style={{ maxHeight }}
      >
        {code}
      </pre>
    </div>
  );
}
