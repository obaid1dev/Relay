import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { HttpParameter, HttpToolConfig, JsonSchema, ToolDefinition } from "@relay/shared";
import { HTTP_METHODS } from "@relay/shared";
import { Button } from "./ui/button";
import { Field } from "./ui/field";
import { Input, Select, Textarea } from "./ui/input";
import { Notice } from "./ui/card";

const parameterLocations: Array<{ value: HttpParameter["in"]; label: string }> = [
  { value: "path", label: "Path" },
  { value: "query", label: "Query" },
  { value: "header", label: "Header" },
];

const scalarTypes = ["string", "integer", "number", "boolean"];

export function EndpointEditor({
  tool,
  onSubmit,
  footer,
}: {
  tool: ToolDefinition;
  onSubmit: (tool: ToolDefinition) => void;
  footer: (submit: () => void, valid: boolean) => React.ReactNode;
}) {
  const http = tool.http!;
  const [name, setName] = useState(tool.name);
  const [title, setTitle] = useState(tool.title ?? "");
  const [description, setDescription] = useState(tool.description);
  const [method, setMethod] = useState(http.method);
  const [path, setPath] = useState(http.path);
  const [baseUrl, setBaseUrl] = useState(http.baseUrl ?? "");
  const [parameters, setParameters] = useState<HttpParameter[]>(http.parameters);
  const [bodyMode, setBodyMode] = useState<HttpToolConfig["bodyMode"]>(http.bodyMode);
  const [bodyText, setBodyText] = useState(JSON.stringify(http.bodySchema ?? { type: "object", properties: {} }, null, 2));
  const [destructive, setDestructive] = useState(Boolean(http.destructive));
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    setNameError(!/^[A-Za-z0-9_-]{1,64}$/.test(name) ? "Use 1–64 letters, numbers, _ or -." : null);
  }, [name]);

  const addParameter = () => {
    setParameters((current) => [
      ...current,
      {
        name: `param_${current.length + 1}`,
        in: "query",
        required: false,
        schema: { type: "string" },
      },
    ]);
  };

  const updateParameter = (index: number, patch: Partial<HttpParameter>) => {
    setParameters((current) => current.map((parameter, itemIndex) => (itemIndex === index ? { ...parameter, ...patch } : parameter)));
  };

  const submit = () => {
    let bodySchema: JsonSchema | undefined;
    if (bodyMode !== "none") {
      try {
        const parsed = JSON.parse(bodyText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setBodyError("The body schema must be a JSON object.");
          return;
        }
        bodySchema = parsed as JsonSchema;
        setBodyError(null);
      } catch {
        setBodyError("That is not valid JSON.");
        return;
      }
    }
    const nextParameters = parameters
      .filter((parameter) => parameter.name.trim())
      .map((parameter) => ({
        ...parameter,
        name: parameter.name.trim(),
        inputKey: (parameter.inputKey || parameter.name).replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "") || "value",
      }));
    const next: ToolDefinition = {
      ...tool,
      name: name.trim(),
      title: title.trim() || undefined,
      description: description.trim() || `${method} ${path}`,
      destructive,
      http: {
        ...http,
        method,
        path: path.trim() || "/",
        baseUrl: baseUrl.trim() || undefined,
        parameters: nextParameters,
        bodyMode,
        bodySchema: bodyMode === "none" ? undefined : bodySchema,
        bodyRequired: bodyMode !== "none",
        destructive,
      },
    };
    onSubmit(next);
  };

  const valid =
    !nameError &&
    description.trim().length >= 3 &&
    path.trim().startsWith("/") &&
    !bodyError;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tool name" hint="What the assistant calls." error={nameError}>
          <Input value={name} onChange={(event) => setName(event.target.value)} className="font-mono text-[12.5px]" maxLength={64} />
        </Field>
        <Field label="Display title" hint="Optional. Defaults to the tool name.">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="List products" />
        </Field>
      </div>

      <Field label="Description" hint="Be specific — the model uses this to choose the tool." error={description.trim().length < 3 ? "Add a short description." : undefined}>
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={2}
          className="min-h-[64px]"
          maxLength={4000}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
        <Field label="Method">
          <Select value={method} onChange={(event) => setMethod(event.target.value as HttpToolConfig["method"])}>
            {HTTP_METHODS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Path" hint="Start with /. Use {name} for path parameters.">
          <Input value={path} onChange={(event) => setPath(event.target.value)} className="font-mono text-[12.5px]" placeholder="/products/{id}" />
        </Field>
      </div>

      <Field label="Base URL" hint="Optional per-endpoint override. The project base URL is used otherwise.">
        <Input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://api.example.com/v1" type="url" />
      </Field>

      <div className="rounded-[9px] border border-border">
        <div className="flex items-center justify-between border-b border-border bg-elevated/40 px-3 py-2">
          <span className="text-[11.5px] font-medium text-muted">Parameters</span>
          <Button variant="ghost" size="sm" className="h-6 text-[11.5px]" onClick={addParameter} icon={<Plus size={11} />}>
            Add
          </Button>
        </div>
        {parameters.length === 0 ? (
          <p className="px-3 py-3 text-[11.5px] text-faint">No parameters. Path placeholders are added automatically.</p>
        ) : (
          <div className="divide-y divide-border">
            {parameters.map((parameter, index) => (
              <div key={index} className="grid gap-2 px-3 py-2 sm:grid-cols-[1fr_90px_100px_80px_28px]">
                <Input
                  value={parameter.name}
                  onChange={(event) => updateParameter(index, { name: event.target.value })}
                  placeholder="name"
                  className="h-7 font-mono text-[11.5px]"
                  aria-label="Parameter name"
                />
                <Select
                  value={parameter.in}
                  onChange={(event) => updateParameter(index, { in: event.target.value as HttpParameter["in"] })}
                  className="h-7 text-[11.5px]"
                  aria-label="Parameter location"
                >
                  {parameterLocations.map((location) => (
                    <option key={location.value} value={location.value}>
                      {location.label}
                    </option>
                  ))}
                </Select>
                <Select
                  value={String(parameter.schema.type ?? "string")}
                  onChange={(event) =>
                    updateParameter(index, { schema: { ...parameter.schema, type: event.target.value } })
                  }
                  className="h-7 text-[11.5px]"
                  aria-label="Parameter type"
                >
                  {scalarTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                  <input
                    type="checkbox"
                    checked={parameter.required}
                    onChange={(event) => updateParameter(index, { required: event.target.checked })}
                    className="h-3 w-3 accent-[color:var(--accent)]"
                  />
                  Required
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-danger/70 hover:text-danger"
                  onClick={() => setParameters((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  aria-label="Remove parameter"
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <Field label="Request body">
          <Select value={bodyMode} onChange={(event) => setBodyMode(event.target.value as HttpToolConfig["bodyMode"])}>
            <option value="none">None</option>
            <option value="nested">JSON body (nested)</option>
            <option value="flattened">JSON body (flattened)</option>
          </Select>
        </Field>
        {bodyMode !== "none" ? (
          <Field label="Body JSON schema" hint="A JSON Schema object." error={bodyError ?? undefined}>
            <Textarea
              value={bodyText}
              onChange={(event) => {
                setBodyText(event.target.value);
                setBodyError(null);
              }}
              rows={5}
              className="min-h-[110px] font-mono text-[11px]"
              spellCheck={false}
            />
          </Field>
        ) : (
          <div className="flex items-end pb-2 text-[11.5px] text-faint">GET and DELETE endpoints usually have no body.</div>
        )}
      </div>

      {method === "DELETE" || destructive ? (
        <label className="flex items-start gap-2 rounded-[8px] border border-danger/25 bg-danger/[0.06] p-3 text-[12px] text-muted">
          <input
            type="checkbox"
            checked={destructive}
            onChange={(event) => setDestructive(event.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 accent-[color:var(--danger)]"
          />
          <span>
            Mark as <span className="font-medium text-ink">destructive</span>. Clients should confirm before calling it, and
            Relay will require an explicit acknowledgement before generating.
          </span>
        </label>
      ) : null}

      {path && !path.startsWith("/") ? <Notice tone="warning">Paths must start with a forward slash.</Notice> : null}

      <div className="flex justify-end gap-2 border-t border-border pt-3">{footer(submit, valid)}</div>
    </div>
  );
}
