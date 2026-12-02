import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2, Wand2 } from "lucide-react";
import type { BrowserStep, BrowserStepType, BrowserToolConfig, DiscoveredElement, ElementLocator } from "@relay/shared";
import { cn, range } from "../lib/utils";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input, Select } from "./ui/input";
import { Field } from "./ui/field";

const stepTypes: Array<{ value: BrowserStepType; label: string }> = [
  { value: "goto", label: "Go to URL" },
  { value: "click", label: "Click" },
  { value: "fill", label: "Fill a field" },
  { value: "press", label: "Press a key" },
  { value: "select", label: "Select an option" },
  { value: "waitForText", label: "Wait for text" },
  { value: "assertText", label: "Assert text" },
  { value: "wait", label: "Wait (ms)" },
];

const strategies: Array<{ value: ElementLocator["by"]; label: string }> = [
  { value: "role", label: "ARIA role + name" },
  { value: "label", label: "Label" },
  { value: "placeholder", label: "Placeholder" },
  { value: "text", label: "Visible text" },
  { value: "testid", label: "Test ID" },
  { value: "css", label: "CSS selector" },
];

function needsLocator(type: BrowserStepType): boolean {
  return ["click", "fill", "press", "select"].includes(type);
}

function usesValue(type: BrowserStepType): boolean {
  return ["fill", "press", "select", "waitForText", "assertText", "wait"].includes(type);
}

function defaultValueFor(type: BrowserStepType): string {
  if (type === "wait") return "800";
  if (type === "press") return "Enter";
  return "";
}

export function ActionEditor({
  value,
  onChange,
  elements,
}: {
  value: BrowserToolConfig;
  onChange: (value: BrowserToolConfig) => void;
  elements: DiscoveredElement[];
}) {
  const updateStep = (index: number, patch: Partial<BrowserStep>) => {
    const steps = value.steps.map((step, stepIndex) => (stepIndex === index ? { ...step, ...patch } : step));
    onChange({ ...value, steps });
  };

  const removeStep = (index: number) => {
    onChange({ ...value, steps: value.steps.filter((_, stepIndex) => stepIndex !== index) });
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.steps.length) return;
    const steps = [...value.steps];
    [steps[index], steps[target]] = [steps[target], steps[index]];
    onChange({ ...value, steps });
  };

  const addStep = (type: BrowserStepType) => {
    const step: BrowserStep = {
      id: `${type}-${Date.now()}-${value.steps.length}`,
      type,
      label: stepTypes.find((item) => item.value === type)?.label,
      ...(type === "goto" ? { url: value.startUrl } : {}),
      ...(usesValue(type) ? { value: defaultValueFor(type) } : {}),
      ...(needsLocator(type)
        ? {
            locator: {
              by: "role" as const,
              role: "button",
              value: "",
              exact: true,
            },
          }
        : {}),
    };
    onChange({ ...value, steps: [...value.steps, step] });
  };

  const params = value.steps.filter((step) => step.useParam && step.paramName);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Start URL" hint="The action always opens this URL first unless a step navigates elsewhere.">
          <Input
            value={value.startUrl}
            onChange={(event) => onChange({ ...value, startUrl: event.target.value })}
            placeholder="https://example.com/app"
            type="url"
          />
        </Field>
        <Field label="Result" hint="What the tool returns.">
          <Select
            value={value.resultMode}
            onChange={(event) => onChange({ ...value, resultMode: event.target.value as BrowserToolConfig["resultMode"] })}
          >
            <option value="text">Visible text</option>
            <option value="screenshot">Screenshot</option>
            <option value="url">Final URL</option>
          </Select>
        </Field>
      </div>

      <div className="rounded-[10px] border border-border">
        <div className="flex items-center justify-between border-b border-border bg-elevated/40 px-3 py-2">
          <span className="text-[11.5px] font-medium text-muted">Steps</span>
          <span className="font-mono text-[10.5px] text-faint">{value.steps.length} step(s)</span>
        </div>

        {value.steps.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
            <Wand2 size={16} className="text-faint" />
            <p className="text-[12px] text-muted">No steps yet. Add the first action below.</p>
          </div>
        ) : (
          <ol>
            {value.steps.map((step, index) => (
              <li
                key={step.id}
                className={cn("space-y-2.5 px-3 py-3", index > 0 && "border-t border-border")}
              >
                <div className="flex items-center gap-2">
                  <GripVertical size={13} className="shrink-0 text-faint" />
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-mono text-[10px] text-faint">
                    {index + 1}
                  </span>
                  <Select
                    value={step.type}
                    onChange={(event) => {
                      const type = event.target.value as BrowserStepType;
                      updateStep(index, {
                        type,
                        ...(needsLocator(type) && !step.locator
                          ? { locator: { by: "role" as const, role: "button", value: "", exact: true } }
                          : {}),
                        ...(usesValue(type) && !step.value ? { value: defaultValueFor(type) } : {}),
                      });
                    }}
                    className="h-7 w-[132px] text-[12px]"
                    aria-label={`Step ${index + 1} type`}
                  >
                    {stepTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </Select>
                  <Input
                    value={step.label ?? ""}
                    onChange={(event) => updateStep(index, { label: event.target.value })}
                    placeholder="Label shown to the assistant"
                    className="h-7 flex-1 text-[12px]"
                  />
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => moveStep(index, -1)} disabled={index === 0} aria-label="Move step up">
                      <ArrowUp size={12} />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => moveStep(index, 1)} disabled={index === value.steps.length - 1} aria-label="Move step down">
                      <ArrowDown size={12} />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-6 w-6 text-danger/70 hover:text-danger" onClick={() => removeStep(index)} aria-label="Remove step">
                      <Trash2 size={12} />
                    </Button>
                  </div>
                </div>

                {step.type === "goto" ? (
                  <Input
                    value={step.url ?? ""}
                    onChange={(event) => updateStep(index, { url: event.target.value })}
                    placeholder={value.startUrl || "https://example.com"}
                    className="h-8 text-[12px]"
                    aria-label="URL"
                  />
                ) : null}

                {needsLocator(step.type) ? (
                  <div className="grid gap-2 sm:grid-cols-[150px_1fr_120px]">
                    <Select
                      value={step.locator?.by ?? "role"}
                      onChange={(event) =>
                        updateStep(index, {
                          locator: {
                            ...(step.locator ?? { value: "" }),
                            by: event.target.value as ElementLocator["by"],
                          },
                        })
                      }
                      className="h-8 text-[12px]"
                      aria-label="Locator strategy"
                    >
                      {strategies.map((strategy) => (
                        <option key={strategy.value} value={strategy.value}>
                          {strategy.label}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={step.locator?.value ?? ""}
                      onChange={(event) =>
                        updateStep(index, {
                          locator: { ...(step.locator ?? { by: "role" }), value: event.target.value },
                        })
                      }
                      placeholder={step.locator?.by === "css" ? "#submit" : "Visible name"}
                      className="h-8 text-[12px]"
                      aria-label="Locator value"
                    />
                    {step.locator?.by === "role" ? (
                      <Input
                        value={step.locator?.role ?? ""}
                        onChange={(event) =>
                          updateStep(index, {
                            locator: { ...(step.locator ?? { by: "role", value: "" }), role: event.target.value },
                          })
                        }
                        placeholder="button"
                        className="h-8 text-[12px]"
                        aria-label="ARIA role"
                      />
                    ) : (
                      <div />
                    )}
                    {elements.length ? (
                      <div className="sm:col-span-3">
                        <Select
                          value=""
                          onChange={(event) => {
                            const element = elements.find((item) => item.id === event.target.value);
                            if (element) updateStep(index, { locator: element.locator });
                          }}
                          className="h-8 text-[12px]"
                          aria-label="Use an observed element"
                        >
                          <option value="">Pick an observed element…</option>
                          {elements
                            .filter((element) => ["button", "link", "input", "textarea", "select", "checkbox"].includes(element.kind))
                            .slice(0, 120)
                            .map((element) => (
                              <option key={element.id} value={element.id}>
                                {element.kind} · {element.name || element.placeholder || element.type || "unnamed"}
                              </option>
                            ))}
                        </Select>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {usesValue(step.type) && step.type !== "wait" ? (
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto_180px]">
                    <Input
                      value={step.useParam ? "" : (step.value ?? "")}
                      onChange={(event) => updateStep(index, { value: event.target.value, useParam: false })}
                      placeholder={step.useParam ? "Uses a tool input" : step.type === "press" ? "Enter" : "Value"}
                      className="h-8 text-[12px]"
                      disabled={step.useParam}
                      aria-label="Step value"
                    />
                    <label className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] border border-border bg-elevated/50 px-2 text-[11.5px] text-muted">
                      <input
                        type="checkbox"
                        checked={Boolean(step.useParam)}
                        onChange={(event) =>
                          updateStep(index, {
                            useParam: event.target.checked,
                            paramName: event.target.checked
                              ? step.paramName || step.label?.replace(/\W+/g, "_").toLowerCase() || "value"
                              : undefined,
                          })
                        }
                        className="h-3 w-3 accent-[color:var(--accent)]"
                      />
                      From input
                    </label>
                    <Input
                      value={step.paramName ?? ""}
                      onChange={(event) => updateStep(index, { paramName: event.target.value })}
                      placeholder="parameter_name"
                      className="h-8 font-mono text-[11.5px]"
                      disabled={!step.useParam}
                      aria-label="Parameter name"
                    />
                  </div>
                ) : null}

                {step.type === "wait" ? (
                  <Input
                    value={step.value ?? "800"}
                    onChange={(event) => updateStep(index, { value: event.target.value })}
                    placeholder="800"
                    type="number"
                    className="h-8 w-[140px] font-mono text-[12px]"
                    aria-label="Wait milliseconds"
                  />
                ) : null}
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-wrap gap-1.5 border-t border-border bg-elevated/30 p-2">
          {(["click", "fill", "press", "select", "waitForText", "assertText", "wait", "goto"] as BrowserStepType[]).map(
            (type) => (
              <Button key={type} variant="secondary" size="sm" className="h-7 text-[11.5px]" onClick={() => addStep(type)} icon={<Plus size={11} />}>
                {stepTypes.find((item) => item.value === type)?.label}
              </Button>
            ),
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-elevated/30 px-3 py-2">
        <span className="text-[11px] text-faint">Tool input parameters:</span>
        {params.length ? (
          params.map((step) => (
            <Badge key={step.id} mono tone="accent">
              {step.paramName}
            </Badge>
          ))
        ) : (
          <span className="text-[11.5px] text-muted">None yet — enable “From input” on a step.</span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Action timeout (ms)" hint="Per-action limit for the generated server.">
          <Input
            type="number"
            min={1000}
            max={180000}
            value={value.timeoutMs ?? 45000}
            onChange={(event) => onChange({ ...value, timeoutMs: Number(event.target.value) || 45000 })}
            className="font-mono text-[12px]"
          />
        </Field>
        <div className="flex items-end pb-1">
          <p className="text-[11.5px] leading-relaxed text-faint">
            Locators are preferred in this order: role + name, label, placeholder, text, test id, CSS. Prefer stable
            locators over nth-child selectors.
          </p>
        </div>
      </div>
    </div>
  );
}
