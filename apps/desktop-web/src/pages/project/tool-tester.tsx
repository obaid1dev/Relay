import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Braces, FlaskConical, Play, Wand2 } from "lucide-react";
import type { JsonSchema, RelayProject, ToolTestResult } from "@relay/shared";
import { api, ApiError } from "../../lib/api";
import { queryKeys } from "../../hooks/use-app-data";
import { useToast } from "../../hooks/use-toast";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Notice } from "../../components/ui/card";
import { Field } from "../../components/ui/field";
import { Input, Select, Textarea } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { MethodBadge } from "../../components/domain-bits";
import { ToolResultView } from "./tool-result";

function exampleFor(schema: JsonSchema): string {
  if (schema.example !== undefined) return typeof schema.example === "string" ? schema.example : JSON.stringify(schema.example);
  if (schema.default !== undefined) return String(schema.default);
  if (schema.enum?.length) return String(schema.enum[0]);
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  if (type === "integer") return String(schema.minimum ?? 1);
  if (type === "number") return String(schema.minimum ?? 1);
  if (type === "boolean") return "true";
  if (type === "array") return "[]";
  if (type === "object") return "{}";
  if (schema.format === "date") return "2026-01-01";
  if (schema.format === "date-time") return "2026-01-01T12:00:00Z";
  return "example";
}

export function ToolTester({ project }: { project: RelayProject }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const enabledTools = useMemo(() => project.tools.filter((tool) => tool.enabled), [project.tools]);
  const [toolName, setToolName] = useState(enabledTools[0]?.name ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ToolTestResult | null>(null);
  const [showSchema, setShowSchema] = useState(false);

  const tool = enabledTools.find((item) => item.name === toolName) ?? enabledTools[0];

  useEffect(() => {
    setValues({});
    setFieldErrors({});
  }, [tool?.name]);

  const properties = tool ? Object.entries(tool.inputSchema.properties ?? {}) : [];
  const required = new Set(tool?.inputSchema.required ?? []);

  const run = useMutation({
    mutationFn: async () => {
      if (!tool) throw new Error("No tool selected.");
      const args: Record<string, unknown> = {};
      const errors: Record<string, string> = {};
      for (const [key, schema] of properties) {
        const raw = values[key];
        const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
        if (raw === undefined || raw === "") {
          if (required.has(key)) errors[key] = "This input is required.";
          continue;
        }
        if (type === "number" || type === "integer") {
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) errors[key] = "Enter a number.";
          else args[key] = type === "integer" ? Math.trunc(parsed) : parsed;
        } else if (type === "boolean") {
          args[key] = raw === "true";
        } else if (type === "object" || type === "array") {
          try {
            args[key] = JSON.parse(raw);
          } catch {
            errors[key] = "Enter valid JSON.";
          }
        } else {
          args[key] = raw;
        }
      }
      if (Object.keys(errors).length) {
        setFieldErrors(errors);
        throw new Error("Check the highlighted inputs.");
      }
      setFieldErrors({});
      return api.projects.test(project.id, tool.name, args);
    },
    onSuccess: (data) => {
      setResult(data.result);
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
      if (data.result.ok) toast.success("Tool call succeeded", `${data.result.durationMs}ms`);
      else toast.error("Tool call failed", data.result.error);
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) toast.error("Test could not run", error.message);
      else if (error instanceof Error && error.message !== "Check the highlighted inputs.") {
        toast.error("Test could not run", error.message);
      }
    },
  });

  const fillExamples = () => {
    const next: Record<string, string> = {};
    for (const [key, schema] of properties) next[key] = exampleFor(schema);
    setValues(next);
    setFieldErrors({});
  };

  if (enabledTools.length === 0) {
    return (
      <Notice tone="warning" title="No enabled tools">
        Enable at least one tool in the Tools tab before testing.
      </Notice>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
      <Card className="overflow-hidden self-start">
        <CardHeader
          title="Call a tool"
          description="Relay spawns the compiled server, performs a real MCP handshake, and calls the tool."
          actions={
            <Button variant="ghost" size="sm" onClick={fillExamples} icon={<Wand2 size={12} />}>
              Examples
            </Button>
          }
        />
        <div className="space-y-4 p-4">
          <Field label="Tool" hint={tool?.description}>
            <Select
              value={tool?.name ?? ""}
              onChange={(event) => {
                setToolName(event.target.value);
                setResult(null);
              }}
            >
              {enabledTools.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>

          {tool?.source === "api" && tool.http ? (
            <div className="flex items-center gap-2 rounded-[8px] border border-border bg-elevated/40 px-2.5 py-2">
              <MethodBadge method={tool.http.method} />
              <span className="truncate font-mono text-[11px] text-muted">{tool.http.path}</span>
              {tool.destructive ? <Badge tone="danger" className="ml-auto">destructive</Badge> : null}
            </div>
          ) : null}

          {properties.length === 0 ? (
            <p className="rounded-[8px] border border-border bg-elevated/30 px-3 py-3 text-[12px] text-muted">
              This tool takes no inputs.
            </p>
          ) : (
            <div className="space-y-3">
              {properties.map(([key, schema]) => {
                const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
                const error = fieldErrors[key];
                const label = (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-mono text-[11.5px] text-ink">{key}</span>
                    {required.has(key) ? <span className="text-danger">*</span> : null}
                    <span className="text-[10px] font-normal text-faint">{type ?? "any"}</span>
                  </span>
                );
                return (
                  <Field key={key} label={label} hint={schema.description} error={error}>
                    {schema.enum?.length ? (
                      <Select
                        value={values[key] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                        invalid={Boolean(error)}
                      >
                        <option value="">Choose…</option>
                        {schema.enum.map((option) => (
                          <option key={String(option)} value={String(option)}>
                            {String(option)}
                          </option>
                        ))}
                      </Select>
                    ) : type === "boolean" ? (
                      <Select
                        value={values[key] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                        invalid={Boolean(error)}
                      >
                        <option value="">Choose…</option>
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </Select>
                    ) : type === "object" || type === "array" ? (
                      <Textarea
                        value={values[key] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                        placeholder={type === "object" ? '{ "key": "value" }' : "[ 1, 2, 3 ]"}
                        rows={3}
                        className="font-mono text-[11px]"
                        invalid={Boolean(error)}
                        spellCheck={false}
                      />
                    ) : (
                      <Input
                        value={values[key] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                        placeholder={type === "number" || type === "integer" ? "0" : "Value"}
                        type={type === "number" || type === "integer" ? "number" : "text"}
                        invalid={Boolean(error)}
                        className={cn(type === "number" || type === "integer" ? "font-mono text-[12px]" : "")}
                      />
                    )}
                  </Field>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setShowSchema((current) => !current)}
              className="inline-flex items-center gap-1 text-[11px] text-faint hover:text-muted"
            >
              <Braces size={11} /> {showSchema ? "Hide" : "Show"} input schema
            </button>
            <Button variant="primary" onClick={() => run.mutate()} loading={run.isPending} icon={<Play size={12} />}>
              Run tool
            </Button>
          </div>

          {showSchema && tool ? (
            <pre className="max-h-[220px] overflow-auto rounded-[8px] border border-border bg-[color:var(--input)] p-2.5 font-mono text-[10.5px] leading-relaxed text-muted">
              {JSON.stringify(tool.inputSchema, null, 2)}
            </pre>
          ) : null}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Result"
          description="The actual response returned over MCP, including timing and server errors."
          actions={
            result ? (
              <Badge tone={result.ok ? "success" : "danger"} dot>
                {result.ok ? "ok" : "error"}
              </Badge>
            ) : null
          }
        />
        <div className="p-4 sm:p-5">
          {result ? (
            <ToolResultView result={result} />
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-elevated text-faint">
                <FlaskConical size={18} />
              </span>
              <p className="text-[13px] font-medium text-ink">Nothing called yet</p>
              <p className="mt-1 max-w-[40ch] text-[12px] leading-relaxed text-muted">
                Fill the inputs and run the tool. A real child process is started for each test, then shut down cleanly.
              </p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
