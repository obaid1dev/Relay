import { useEffect, useRef, useState } from "react";
import type { Job } from "@relay/shared";
import { AlertCircle, Check, CircleDashed, Loader2, MinusCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { Notice } from "./ui/card";

export function JobProgress({ job, compact }: { job?: Job; compact?: boolean }) {
  const [showDetail, setShowDetail] = useState<string | null>(null);
  const done = job?.steps.filter((step) => step.status === "done" || step.status === "skipped").length ?? 0;
  const total = job?.steps.length ?? 0;
  const percent = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className={cn("space-y-3", compact ? "" : "py-1")}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
          {job?.status === "running" ? <Loader2 size={13} className="animate-spin text-[color:var(--accent)]" /> : null}
          {job?.status === "succeeded" ? <Check size={13} className="text-success" /> : null}
          {job?.status === "failed" ? <AlertCircle size={13} className="text-danger" /> : null}
          {job?.title ?? "Preparing…"}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-faint">
          {done}/{total || "—"}
        </span>
      </div>

      <div className="h-1 w-full overflow-hidden rounded-full bg-elevated">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500 ease-out",
            job?.status === "failed" ? "bg-danger" : job?.status === "succeeded" ? "bg-success" : "bg-accent",
          )}
          style={{ width: `${job?.status === "succeeded" ? 100 : percent}%` }}
        />
      </div>

      <ol className="space-y-0.5">
        {(job?.steps ?? []).map((step) => {
          const open = showDetail === step.id;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => setShowDetail(open ? null : step.id)}
                disabled={!step.detail}
                className={cn(
                  "flex w-full items-start gap-2 rounded-[6px] px-1.5 py-1.5 text-left transition-colors",
                  step.detail ? "hover:bg-hover" : "cursor-default",
                )}
              >
                <span className="mt-0.5">
                  {step.status === "done" ? (
                    <Check size={13} className="text-success" />
                  ) : step.status === "running" ? (
                    <Loader2 size={13} className="animate-spin text-[color:var(--accent)]" />
                  ) : step.status === "error" ? (
                    <AlertCircle size={13} className="text-danger" />
                  ) : step.status === "skipped" ? (
                    <MinusCircle size={13} className="text-faint" />
                  ) : (
                    <CircleDashed size={13} className="text-faint" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-[12.5px]",
                      step.status === "pending" ? "text-faint" : step.status === "error" ? "text-danger" : "text-ink",
                      step.status === "skipped" && "text-faint line-through decoration-border",
                    )}
                  >
                    {step.label}
                  </span>
                  {step.detail && open ? (
                    <span className="mt-1 block max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-faint">
                      {step.detail}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {job?.status === "failed" && job.error ? (
        <Notice tone="danger" title="The operation failed">
          {job.error}
        </Notice>
      ) : null}
    </div>
  );
}

export function useJobPolling(job?: Job, onDone?: (job: Job) => void) {
  const lastStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!job) return;
    if (job.status !== "running" && lastStatus.current !== job.status) {
      lastStatus.current = job.status;
      onDone?.(job);
    }
    if (job.status === "running") lastStatus.current = "running";
  }, [job, onDone]);
}
