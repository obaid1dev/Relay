import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Wrench,
} from "lucide-react";
import type { DiscoveredElement, ToolDefinition } from "@relay/shared";
import { cn, titleCase } from "../../lib/utils";
import { useToast } from "../../hooks/use-toast";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Notice } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Field } from "../../components/ui/field";
import { Input, Select, Textarea } from "../../components/ui/input";
import { Dialog, ConfirmDialog } from "../../components/ui/dialog";
import { MethodBadge } from "../../components/domain-bits";
import { ActionEditor } from "../../components/action-editor";
import { EndpointEditor } from "../../components/endpoint-editor";
import {
  browserToolForElement,
  browserToolForForm,
  manualTool,
  emptyApiTool,
  parametersFromPath,
  rebuildApiSchema,
  schemaFromSteps,
  toolSourceMismatch,
  type WizardState,
} from "./wizard-types";

export function ToolsStep({
  state,
  patch,
  onContinue,
}: {
  state: WizardState;
  patch: (value: Partial<WizardState>) => void;
  onContinue: () => void;
}) {
  const toast = useToast();
  const isWebsite = state.sourceType === "website";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [destructiveId, setDestructiveId] = useState<string | null>(null);

  const tools = state.tools;
  const editing = tools.find((tool) => tool.id === editingId);
  const enabledCount = tools.filter((tool) => tool.enabled).length;
  const destructiveTool = tools.find((tool) => tool.id === destructiveId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tools.filter((tool) => {
      if (filter === "enabled" && !tool.enabled) return false;
      if (filter === "disabled" && tool.enabled) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        (tool.http?.path ?? "").toLowerCase().includes(q) ||
        (tool.title ?? "").toLowerCase().includes(q)
      );
    });
  }, [tools, search, filter]);

  const setTool = (id: string, next: ToolDefinition) => {
    patch({ tools: tools.map((tool) => (tool.id === id ? next : tool)) });
  };

  const toggle = (tool: ToolDefinition, enabled: boolean) => {
    if (enabled && tool.destructive && !tool.destructiveAcknowledged) {
      setDestructiveId(tool.id);
      return;
    }
    setTool(tool.id, { ...tool, enabled });
  };

  const remove = (id: string) => {
    patch({ tools: tools.filter((tool) => tool.id !== id) });
  };

  const duplicate = (tool: ToolDefinition) => {
    const taken = new Set(tools.map((item) => item.name));
    let name = `${tool.name}_copy`;
    let index = 2;
    while (taken.has(name)) name = `${tool.name}_copy_${index++}`;
    patch({
      tools: [...tools, { ...tool, id: `${tool.id}-copy-${Date.now()}`, name, title: `${tool.title ?? tool.name} copy` }],
    });
  };

  const saveApiTool = (next: ToolDefinition) => {
    const missing = parametersFromPath(next.http?.path ?? "").filter(
      (parameter) => !(next.http?.parameters ?? []).some((existing) => existing.name === parameter.name && existing.in === "path"),
    );
    const withParams = {
      ...next,
      http: next.http ? { ...next.http, parameters: [...missing, ...next.http.parameters] } : next.http,
    };
    setTool(next.id, rebuildApiSchema(withParams));
    setEditingId(null);
    toast.success("Endpoint updated", withParams.name);
  };

  const saveBrowserTool = (next: ToolDefinition) => {
    const synced: ToolDefinition = next.browser
      ? {
          ...next,
          inputSchema: schemaFromSteps(next.browser.steps),
        }
      : next;
    setTool(next.id, synced);
    setEditingId(null);
    toast.success("Action updated", synced.name);
  };

  const addBlank = () => {
    const taken = new Set(tools.map((tool) => tool.name));
    patch({
      tools: [
        ...tools,
        isWebsite ? manualTool(taken) : emptyApiTool(taken, state.analysis?.baseUrl ?? state.baseUrl),
      ],
    });
    setAddOpen(false);
  };

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <CardHeader
          title={isWebsite ? "Browser actions" : "API tools"}
          description={
            isWebsite
              ? "Each action is a recorded sequence of real Playwright steps. Edit anything before generating."
              : "Each enabled operation becomes an MCP tool with a typed input schema."
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => patch({ tools: tools.map((tool) => ({ ...tool, enabled: true, destructiveAcknowledged: tool.destructive ? tool.destructiveAcknowledged : true })) })}
              >
                Enable all
              </Button>
              <Button size="sm" variant="ghost" onClick={() => patch({ tools: tools.map((tool) => ({ ...tool, enabled: false })) })}>
                Disable all
              </Button>
              <Button size="sm" variant="secondary" icon={<Plus size={12} />} onClick={() => setAddOpen(true)}>
                {isWebsite ? "Add action" : "Add endpoint"}
              </Button>
            </>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
              <Wrench size={12} className="text-faint" />
              <span className="font-mono tabular-nums text-ink">{enabledCount}</span> of{" "}
              <span className="font-mono tabular-nums text-ink">{tools.length}</span> enabled
            </span>
            {tools.some((tool) => tool.enabled && tool.destructive) ? (
              <Badge tone="danger" dot>
                destructive
              </Badge>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={filter}
              onChange={(event) => setFilter(event.target.value as typeof filter)}
              className="h-7 w-[104px] text-[11.5px]"
              aria-label="Filter tools"
            >
              <option value="all">All</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </Select>
            <div className="w-[190px]">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter tools…"
                icon={<Search size={12} />}
                className="h-7 text-[12px]"
                aria-label="Search tools"
              />
            </div>
          </div>
        </div>

        {tools.length === 0 ? (
          <EmptyState
            bordered={false}
            icon={<Wrench size={18} />}
            title={isWebsite ? "No actions yet" : "No endpoints yet"}
            description={
              isWebsite
                ? "Add an action from the observed page elements, turn a form into a fill-and-submit tool, or start from a blank action."
                : state.sourceType === "api"
                  ? "Relay could not find an OpenAPI document. Add endpoints manually — you control method, path, and inputs."
                  : "Add an endpoint manually to continue."
            }
            actions={
              <Button variant="primary" size="sm" icon={<Plus size={12} />} onClick={() => setAddOpen(true)}>
                {isWebsite ? "Add an action" : "Add an endpoint"}
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-faint">No tools match this filter.</div>
        ) : (
          <ul>
            {filtered.map((tool, index) => {
              const mismatch = toolSourceMismatch(tool, state.sourceType);
              return (
                <li
                  key={tool.id}
                  className={cn(
                    "group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-hover/60",
                    index > 0 && "border-t border-border",
                    !tool.enabled && "opacity-60",
                  )}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={tool.enabled}
                    aria-label={`${tool.enabled ? "Disable" : "Enable"} ${tool.name}`}
                    onClick={() => toggle(tool, !tool.enabled)}
                    className={cn(
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                      tool.enabled
                        ? "border-accent bg-accent text-[color:var(--accent-contrast)]"
                        : "border-border-strong bg-input",
                    )}
                  >
                    {tool.enabled ? <Check size={11} strokeWidth={3} /> : null}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tool.source === "api" && tool.http ? <MethodBadge method={tool.http.method} /> : null}
                      <span className="font-mono text-[12px] font-medium text-ink">{tool.name}</span>
                      {tool.source === "api" && tool.http ? (
                        <span className="truncate font-mono text-[10.5px] text-faint">{tool.http.path}</span>
                      ) : (
                        <span className="truncate font-mono text-[10.5px] text-faint">
                          {tool.browser?.steps.length ?? 0} steps · {tool.browser?.resultMode}
                        </span>
                      )}
                      {tool.destructive ? (
                        <Badge tone="danger">
                          <ShieldAlert size={9} /> destructive
                        </Badge>
                      ) : null}
                      {mismatch ? <Badge tone="warning">wrong source</Badge> : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted">{tool.description}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {Object.keys(tool.inputSchema.properties ?? {})
                        .slice(0, 6)
                        .map((key) => (
                          <span
                            key={key}
                            className="rounded-[3px] border border-border bg-elevated/60 px-1.5 font-mono text-[9.5px] text-faint"
                          >
                            {key}
                          </span>
                        ))}
                      {Object.keys(tool.inputSchema.properties ?? {}).length > 6 ? (
                        <span className="px-1 font-mono text-[9.5px] text-faint">
                          +{Object.keys(tool.inputSchema.properties ?? {}).length - 6}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                    <Button variant="ghost" size="icon" onClick={() => setEditingId(tool.id)} aria-label={`Edit ${tool.name}`}>
                      <Pencil size={12} />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => duplicate(tool)} aria-label={`Duplicate ${tool.name}`}>
                      <Copy size={12} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="hover:text-danger"
                      onClick={() => remove(tool.id)}
                      aria-label={`Remove ${tool.name}`}
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {!isWebsite && state.sourceType === "api" && tools.length === 0 ? (
        <Notice tone="info" title="Manual mode">
          Relay reads the documentation page honestly: if no OpenAPI document is available, it does not guess. Define
          the endpoints you know and generate a working server from them.
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11.5px] text-faint">
          {enabledCount === 0
            ? "Enable at least one tool to continue."
            : "Disabled tools are written to the project as commented-out definitions and are not registered."}
        </p>
        <Button variant="primary" onClick={onContinue} disabled={enabledCount === 0} iconRight={<ArrowRight size={13} />}>
          Continue
        </Button>
      </div>

      {/* API editor */}
      <Dialog
        open={Boolean(editing && editing.source === "api")}
        onClose={() => setEditingId(null)}
        title="Edit API endpoint"
        description="The generated server sends this request with the inputs described below."
        width="lg"
        dismissible={false}
      >
        {editing && editing.http ? (
          <EndpointEditor
            tool={editing}
            onSubmit={saveApiTool}
            footer={(submit, valid) => (
              <>
                <Button variant="ghost" onClick={() => setEditingId(null)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={submit} disabled={!valid}>
                  Save endpoint
                </Button>
              </>
            )}
          />
        ) : null}
      </Dialog>

      {/* Browser editor */}
      <Dialog
        open={Boolean(editing && editing.source === "browser")}
        onClose={() => setEditingId(null)}
        title="Edit browser action"
        description="These steps run in the generated server against the selected browser profile."
        width="lg"
        dismissible={false}
      >
        {editing?.browser ? (
          <BrowserToolForm tool={editing} onSave={saveBrowserTool} onCancel={() => setEditingId(null)} elements={state.inspection?.elements ?? []} />
        ) : null}
      </Dialog>

      <AddActionDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        state={state}
        onAddBlank={addBlank}
        onAddElement={(element) => {
          const taken = new Set(tools.map((tool) => tool.name));
          const tool = browserToolForElement(element, state.inspection?.url ?? state.url, taken);
          patch({ tools: [...tools, tool] });
          setAddOpen(false);
          toast.success("Action added", tool.name);
        }}
        onAddForm={(form, submitElement) => {
          const taken = new Set(tools.map((tool) => tool.name));
          const tool = browserToolForForm(form, submitElement, state.inspection?.url ?? state.url, taken);
          patch({ tools: [...tools, tool] });
          setAddOpen(false);
          toast.success("Form action added", tool.name);
        }}
      />

      <ConfirmDialog
        open={Boolean(destructiveTool)}
        onClose={() => setDestructiveId(null)}
        onConfirm={() => {
          if (!destructiveTool) return;
          setTool(destructiveTool.id, { ...destructiveTool, enabled: true, destructiveAcknowledged: true });
          setDestructiveId(null);
        }}
        title="Enable a destructive tool?"
        confirmLabel="I understand, enable it"
        destructive
        description={
          <>
            <span className="font-mono text-ink">{destructiveTool?.name}</span> can modify or delete data at the target. Make
            sure that is intended. The generated tool description will tell the client it is destructive.
          </>
        }
      />
    </div>
  );
}

function BrowserToolForm({
  tool,
  onSave,
  onCancel,
  elements,
}: {
  tool: ToolDefinition;
  onSave: (tool: ToolDefinition) => void;
  onCancel: () => void;
  elements: DiscoveredElement[];
}) {
  const [name, setName] = useState(tool.name);
  const [title, setTitle] = useState(tool.title ?? "");
  const [description, setDescription] = useState(tool.description);
  const [config, setConfig] = useState(tool.browser!);
  const valid = /^[A-Za-z0-9_-]{1,64}$/.test(name) && description.trim().length >= 3 && config.steps.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Tool name"
          hint="Letters, numbers, _ or -."
          error={!/^[A-Za-z0-9_-]{1,64}$/.test(name) ? "Use 1–64 letters, numbers, _ or -." : undefined}
        >
          <Input value={name} onChange={(event) => setName(event.target.value)} className="font-mono text-[12.5px]" maxLength={64} />
        </Field>
        <Field label="Display title" hint="Optional.">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Search orders" />
        </Field>
      </div>
      <Field label="Description" hint="Tell the model exactly when to use this action.">
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={4000} />
      </Field>
      <ActionEditor value={config} onChange={setConfig} elements={elements} />
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() =>
            onSave({
              ...tool,
              name,
              title: title.trim() || undefined,
              description,
              browser: config,
            })
          }
        >
          Save action
        </Button>
      </div>
    </div>
  );
}

function AddActionDialog({
  open,
  onClose,
  state,
  onAddBlank,
  onAddElement,
  onAddForm,
}: {
  open: boolean;
  onClose: () => void;
  state: WizardState;
  onAddBlank: () => void;
  onAddElement: (element: DiscoveredElement) => void;
  onAddForm: (form: NonNullable<WizardState["inspection"]>["forms"][number], submitElement?: DiscoveredElement) => void;
}) {
  const [tab, setTab] = useState<"elements" | "forms" | "blank">("elements");
  const [search, setSearch] = useState("");
  const [submitByForm, setSubmitByForm] = useState<Record<string, string>>({});
  const inspection = state.inspection;
  const elements = inspection?.elements ?? [];

  const buttons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return elements
      .filter((element) => ["button", "link", "input", "select", "checkbox", "textarea"].includes(element.kind))
      .filter((element) => !q || `${element.name} ${element.placeholder ?? ""} ${element.kind}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [elements, search]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={state.sourceType === "website" ? "Add a browser action" : "Add an API endpoint"}
      description={
        state.sourceType === "website"
          ? "Start from something Relay actually observed on the page, or build an action by hand."
          : "Define the method, path, and inputs yourself."
      }
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {tab === "blank" ? (
            <Button variant="primary" onClick={onAddBlank} icon={<Plus size={12} />}>
              Create blank tool
            </Button>
          ) : null}
        </>
      }
    >
      {state.sourceType !== "website" ? (
        <div className="rounded-[9px] border border-border bg-elevated/30 px-3 py-4">
          <p className="text-[12.5px] leading-relaxed text-muted">
            Manual endpoints are first-class: you choose the method, path, base URL, parameters, and optional JSON body
            schema. Relay compiles them into the same generated server as imported operations.
          </p>
          <Button className="mt-3" variant="primary" size="sm" onClick={onAddBlank} icon={<Plus size={12} />}>
            Add an endpoint
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-border bg-elevated/60 p-0.5">
            {([
              { value: "elements", label: `Elements (${elements.length})` },
              { value: "forms", label: `Forms (${inspection?.forms.length ?? 0})` },
              { value: "blank", label: "Blank" },
            ] as const).map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={cn(
                  "h-7 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors",
                  tab === item.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === "elements" ? (
            <>
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search observed buttons, links, and fields…"
                icon={<Search size={12} />}
                className="h-8 text-[12px]"
              />
              {buttons.length === 0 ? (
                <p className="py-6 text-center text-[12px] text-faint">
                  {inspection ? "No matching elements. Try a blank action." : "Inspect a page first to see elements."}
                </p>
              ) : (
                <div className="max-h-[320px] overflow-y-auto rounded-[8px] border border-border">
                  {buttons.map((element, index) => (
                    <div
                      key={element.id}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-2",
                        index > 0 && "border-t border-border",
                      )}
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block truncate text-[12.5px] text-ink">
                          {element.name || element.placeholder || element.type || "Unnamed"}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-faint">
                          {element.kind} · {element.locator.by}:{element.locator.value.slice(0, 48)}
                        </span>
                      </span>
                      <Button variant="secondary" size="sm" className="h-7 text-[11.5px]" onClick={() => onAddElement(element)} icon={<Plus size={11} />}>
                        Add
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}

          {tab === "forms" ? (
            inspection?.forms.length ? (
              <div className="space-y-2">
                {inspection.forms.map((form) => {
                  const candidateButtons = elements.filter(
                    (element) => element.kind === "button" || (element.kind === "input" && element.type === "submit"),
                  );
                  const selectedId = submitByForm[form.id] ?? candidateButtons.find((element) => /submit|save|send|sign in|log in|continue|search/i.test(element.name))?.id ?? "";
                  return (
                    <div key={form.id} className="rounded-[9px] border border-border p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-medium text-ink">{form.name || "Unnamed form"}</p>
                          <p className="mt-0.5 text-[11px] text-faint">
                            {form.fields.length} fields: {form.fields.map((field) => field.name || field.placeholder || field.kind).join(", ")}
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-7 shrink-0 text-[11.5px]"
                          onClick={() => onAddForm(form, candidateButtons.find((element) => element.id === selectedId))}
                          disabled={form.fields.length === 0}
                        >
                          Use form
                        </Button>
                      </div>
                      <div className="mt-2.5">
                        <Select
                          value={selectedId}
                          onChange={(event) => setSubmitByForm((current) => ({ ...current, [form.id]: event.target.value }))}
                          className="h-7 text-[11.5px]"
                          aria-label="Submit button"
                        >
                          <option value="">No submit click (inspect result only)</option>
                          {candidateButtons.map((element) => (
                            <option key={element.id} value={element.id}>
                              Submit: {element.name || element.type || "button"}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-[12px] text-faint">No forms were observed on this page.</p>
            )
          ) : null}

          {tab === "blank" ? (
            <div className="rounded-[9px] border border-border bg-elevated/30 px-3 py-4">
              <p className="text-[12.5px] leading-relaxed text-muted">
                Start from an empty action, then add navigation, clicks, fills, waits, and assertions. Use “From input” on
                a step to expose it as a tool parameter.
              </p>
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
