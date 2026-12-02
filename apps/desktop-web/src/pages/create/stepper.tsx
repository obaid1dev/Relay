import { Check } from "lucide-react";
import { cn } from "../../lib/utils";
import type { WizardStep } from "./wizard-types";

const steps: Array<{ id: WizardStep; label: string; hint: string }> = [
  { id: "source", label: "Source", hint: "What should Relay learn?" },
  { id: "connect", label: "Connect", hint: "Read the website or document" },
  { id: "tools", label: "Tools", hint: "Choose what the assistant can do" },
  { id: "review", label: "Generate", hint: "Name, auth, and build" },
];

export function WizardStepper({
  current,
  furthest,
  onJump,
}: {
  current: WizardStep;
  furthest: number;
  onJump: (step: WizardStep) => void;
}) {
  const currentIndex = steps.findIndex((step) => step.id === current);
  return (
    <ol className="flex flex-wrap items-center gap-2 sm:gap-3">
      {steps.map((step, index) => {
        const active = step.id === current;
        const done = index < currentIndex;
        const reachable = index <= furthest;
        return (
          <li key={step.id} className="flex items-center gap-2 sm:gap-3">
            {index > 0 ? <span className={cn("h-px w-4 sm:w-6", done || active ? "bg-accent/40" : "bg-border")} /> : null}
            <button
              type="button"
              onClick={() => reachable && onJump(step.id)}
              disabled={!reachable}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-[7px] px-1 py-0.5 text-left transition-colors",
                reachable ? "hover:bg-hover" : "cursor-default",
                !reachable && "opacity-50",
              )}
            >
              <span
                className={cn(
                  "flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border font-mono text-[10.5px] transition-colors",
                  active
                    ? "border-accent bg-accent text-[color:var(--accent-contrast)]"
                    : done
                      ? "border-success/40 bg-success/10 text-success"
                      : "border-border bg-elevated text-faint",
                )}
              >
                {done ? <Check size={11} strokeWidth={3} /> : index + 1}
              </span>
              <span className="hidden min-w-0 sm:block">
                <span className={cn("block text-[12.5px] font-medium leading-4", active ? "text-ink" : "text-muted")}>
                  {step.label}
                </span>
                <span className="block text-[10.5px] leading-4 text-faint">{step.hint}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
