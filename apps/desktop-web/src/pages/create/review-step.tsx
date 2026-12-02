import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  FolderCog,
  KeyRound,
  Package,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import { slugify } from "@relay/shared";
import { api } from "../../lib/api";
import { useSettings } from "../../hooks/use-app-data";
import { useToast } from "../../hooks/use-toast";
import { cn, truncatePath } from "../../lib/utils";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Notice } from "../../components/ui/card";
import { Field, Switch } from "../../components/ui/field";
import { Input, Select, Textarea } from "../../components/ui/input";
import { MethodBadge, SourceIcon, SourceLabel } from "../../components/domain-bits";
import type { WizardState } from "./wizard-types";

export function ReviewStep({
  state,
  patch,
  onBack,
  onGenerate,
  submitting,
}: {
  state: WizardState;
  patch: (value: Partial<WizardState>) => void;
  onBack: () => void;
  onGenerate: () => void;
  submitting: boolean;
}) {
  const toast = useToast();
  const { data: settingsData } = useSettings();
  const [showSecret, setShowSecret] = useState(false);
  const isWebsite = state.sourceType === "website";
  const enabled = state.tools.filter((tool) => tool.enabled);
  const projectDirectory = settingsData?.settings.projectDirectory ?? "~/.relay/projects";
  const slug = slugify(state.name) || "mcp-server";

  const nameError = state.name.trim().length < 2 ? "Give the server a name with at least 2 characters." : null;
  const baseUrlError =
    !isWebsite && state.baseUrl.trim()
      ? (() => {
          try {
            const url = new URL(state.baseUrl.trim());
            return url.protocol === "http:" || url.protocol === "https:" ? null : "Use http:// or https://.";
          } catch {
            return "Enter a valid URL.";
          }
        })()
      : !isWebsite && !state.baseUrl.trim()
        ? "A base URL is needed for API requests."
        : null;

  let authError: string | null = null;
  if (!isWebsite) {
    if (["bearer", "apiKey", "basic"].includes(state.authType) && !state.authValue.trim()) {
      authError = "Enter the credential, or choose a different authentication type.";
    }
    if (state.authType === "custom") {
      if (!state.headersJson.trim()) authError = "Add at least one custom header.";
      else {
        try {
          const parsed = JSON.parse(state.headersJson);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) authError = "Headers must be a JSON object.";
        } catch {
          authError = "Custom headers must be valid JSON.";
        }
      }
    }
    if (state.authType === "apiKey" && !state.authHeaderName.trim()) {
      authError = "Name the header that carries the API key.";
    }
  }

  const destructiveUnacknowledged = enabled.filter((tool) => tool.destructive && !tool.destructiveAcknowledged);
  const valid = !nameError && !baseUrlError && !authError && enabled.length > 0 && destructiveUnacknowledged.length === 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <CardHeader title="Server details" description="This is how the project appears in Relay and to your assistant." />
          <div className="space-y-4 p-4 sm:p-5">
            <Field label="Name" hint="Used for the MCP server key and project folder name." error={nameError ?? undefined}>
              <Input
                value={state.name}
                onChange={(event) => patch({ name: event.target.value })}
                placeholder="Acme support"
                maxLength={60}
                invalid={Boolean(nameError)}
              />
            </Field>
            <Field label="Description" hint="Optional. A sentence about what this server gives the assistant.">
              <Textarea
                value={state.description}
                onChange={(event) => patch({ description: event.target.value })}
                placeholder="Read products, create orders, and check feedback in the Acme API."
                rows={2}
                maxLength={400}
              />
            </Field>

            {!isWebsite ? (
              <Field
                label="API base URL"
                hint="Requests are sent here. You can change it later in project settings."
                error={baseUrlError ?? undefined}
              >
                <Input
                  value={state.baseUrl}
                  onChange={(event) => patch({ baseUrl: event.target.value })}
                  placeholder="https://api.example.com/v1"
                  type="url"
                  className="font-mono text-[12.5px]"
                  invalid={Boolean(baseUrlError)}
                />
              </Field>
            ) : (
              <div className="rounded-[9px] border border-border bg-elevated/40 p-3">
                <p className="text-[11px] uppercase tracking-[0.06em] text-faint">Automation target</p>
                <p className="mt-1 break-all font-mono text-[11.5px] text-muted">{state.inspection?.url ?? state.url}</p>
                <p className="mt-2 text-[11.5px] text-faint">
                  Runs with browser session: <span className="text-muted">{state.sessionId ? "assigned profile" : "none"}</span>
                </p>
              </div>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title={isWebsite ? "Browser session" : "Authentication"}
            description={
              isWebsite
                ? "The generated server uses the same Chromium profile you signed in with."
                : "Credentials are encrypted locally and injected as environment variables at runtime."
            }
            actions={
              isWebsite ? (
                <Badge tone="accent" dot>
                  Playwright
                </Badge>
              ) : (
                <Badge tone={authError ? "danger" : "success"} dot>
                  {authError ? "Needs attention" : "Ready"}
                </Badge>
              )
            }
          />
          <div className="space-y-4 p-4 sm:p-5">
            {isWebsite ? (
              <div className="space-y-3 text-[12.5px] leading-relaxed text-muted">
                <p>
                  Relay never exports cookies or passwords. The generated server launches Chromium with
                  <span className="font-mono text-[11px]"> RELAY_BROWSER_PROFILE</span> pointing at the session’s profile
                  folder.
                </p>
                <Notice tone="warning" title="Close Relay's copy before running the generated server">
                  A Chromium profile can only be used by one process at a time. If the session is open in Relay, close it
                  or the generated server cannot launch.
                </Notice>
              </div>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Type">
                    <Select
                      value={state.authType}
                      onChange={(event) => patch({ authType: event.target.value as WizardState["authType"] })}
                    >
                      <option value="none">No authentication</option>
                      <option value="bearer">Bearer token</option>
                      <option value="apiKey">API key header</option>
                      <option value="basic">Basic auth</option>
                      <option value="custom">Custom headers</option>
                    </Select>
                  </Field>
                  {state.authType === "apiKey" ? (
                    <Field label="Header name" hint="The header that carries the key.">
                      <Input
                        value={state.authHeaderName}
                        onChange={(event) => patch({ authHeaderName: event.target.value })}
                        placeholder="X-API-Key"
                        className="font-mono text-[12.5px]"
                      />
                    </Field>
                  ) : (
                    <div className="hidden sm:block" />
                  )}
                </div>

                {["bearer", "apiKey", "basic"].includes(state.authType) ? (
                  <Field
                    label={state.authType === "basic" ? "Username and password" : "Credential"}
                    hint={
                      state.authType === "basic"
                        ? "Enter as username:password. Relay base64-encodes it at request time."
                        : "Stored encrypted in Relay's local database. Never written into generated source."
                    }
                    error={authError ?? undefined}
                  >
                    <Input
                      type={showSecret ? "text" : "password"}
                      value={state.authValue}
                      onChange={(event) => patch({ authValue: event.target.value })}
                      placeholder={state.authType === "bearer" ? "sk_live_…" : state.authType === "basic" ? "user:password" : "Your API key"}
                      autoComplete="off"
                      spellCheck={false}
                      className="font-mono text-[12px]"
                      icon={<KeyRound size={13} />}
                      suffix={
                        <button
                          type="button"
                          onClick={() => setShowSecret((current) => !current)}
                          className="rounded p-1 text-faint hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                          aria-label={showSecret ? "Hide credential" : "Show credential"}
                        >
                          {showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      }
                    />
                  </Field>
                ) : null}

                {state.authType === "custom" ? (
                  <Field label="Custom headers (JSON)" hint="A JSON object of string header names to values." error={authError ?? undefined}>
                    <Textarea
                      value={state.headersJson}
                      onChange={(event) => patch({ headersJson: event.target.value })}
                      placeholder={'{\n  "X-API-Key": "…",\n  "X-Org": "acme"\n}'}
                      rows={4}
                      className="font-mono text-[11.5px]"
                      spellCheck={false}
                    />
                  </Field>
                ) : null}

                {state.authType === "none" ? (
                  <p className="text-[12px] text-muted">
                    The generated tools call the API without credentials. Good for public APIs and the Relay demo.
                  </p>
                ) : null}

                <div className="flex items-start gap-2 rounded-[8px] border border-border bg-elevated/30 px-3 py-2 text-[11.5px] leading-relaxed text-faint">
                  <ShieldCheck size={13} className="mt-0.5 shrink-0 text-success" />
                  Relay encrypts credentials with AES-256-GCM using a key stored at{" "}
                  <span className="font-mono text-[10.5px]">~/.relay/secret.key</span>. It never logs request bodies or
                  credentials.
                </div>
              </>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Runtime options" />
          <div className="divide-y divide-border px-4 sm:px-5">
            <Switch
              checked={state.installDependencies}
              onChange={(next) => patch({ installDependencies: next })}
              label="Install dependencies and build now"
              description="Runs npm install and npm run build in the generated folder. This takes a minute the first time."
            />
            <div className="grid gap-3 py-3 sm:grid-cols-2">
              <Field label="Request timeout (ms)" hint="Applied to each tool call.">
                <Input
                  type="number"
                  min={1000}
                  max={300000}
                  value={state.timeoutMs}
                  onChange={(event) => patch({ timeoutMs: Number(event.target.value) || 45000 })}
                  className="font-mono text-[12px]"
                />
              </Field>
              <div className="flex items-end pb-1 text-[11.5px] leading-relaxed text-faint">
                Transport is stdio. The server is started by the MCP client, not exposed on a port.
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        <Card className="overflow-hidden lg:sticky lg:top-[76px]">
          <CardHeader title="Summary" description="What Relay will generate." />
          <div className="space-y-3 p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-elevated text-muted">
                <SourceIcon source={state.sourceType} size={15} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium text-ink">{state.name || "Untitled server"}</p>
                <p className="text-[11px] text-faint">
                  <SourceLabel source={state.sourceType} /> · {enabled.length} tools
                </p>
              </div>
            </div>

            <div className="space-y-1.5 rounded-[8px] border border-border bg-elevated/30 p-2.5">
              <p className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.06em] text-faint">
                <FolderCog size={11} /> Project folder
              </p>
              <p className="break-all font-mono text-[10.5px] leading-relaxed text-muted">
                {truncatePath(`${projectDirectory}\\${slug}-xxxxxx`, 54)}
              </p>
              <p className="flex items-center gap-1.5 pt-1 text-[10.5px] uppercase tracking-[0.06em] text-faint">
                <Terminal size={11} /> Entry
              </p>
              <p className="break-all font-mono text-[10.5px] text-muted">dist/index.js</p>
            </div>

            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.06em] text-faint">
                <Wrench size={11} /> Tools
              </p>
              <ul className="space-y-1">
                {enabled.slice(0, 6).map((tool) => (
                  <li key={tool.id} className="flex items-center gap-1.5 text-[11.5px]">
                    {tool.source === "api" && tool.http ? <MethodBadge method={tool.http.method} /> : null}
                    <span className={cn("truncate font-mono text-[10.5px]", tool.destructive ? "text-danger" : "text-muted")}>
                      {tool.name}
                    </span>
                  </li>
                ))}
                {enabled.length > 6 ? (
                  <li className="pl-1 text-[11px] text-faint">+{enabled.length - 6} more</li>
                ) : null}
              </ul>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <Badge tone="neutral">
                <Terminal size={9} /> stdio
              </Badge>
              {state.installDependencies ? (
                <Badge tone="neutral">
                  <Package size={9} /> build now
                </Badge>
              ) : (
                <Badge tone="warning">
                  <Package size={9} /> install later
                </Badge>
              )}
              <Badge tone="neutral">
                <Sparkles size={9} /> TypeScript
              </Badge>
            </div>

            {destructiveUnacknowledged.length ? (
              <Notice tone="warning" title="Confirm destructive tools">
                {destructiveUnacknowledged.map((tool) => tool.name).join(", ")} can change data. Re-open the tools step to
                acknowledge them.
              </Notice>
            ) : null}

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => {
                if (!valid) {
                  toast.error("Check the highlighted fields", nameError ?? baseUrlError ?? authError ?? undefined);
                  return;
                }
                onGenerate();
              }}
              loading={submitting}
              icon={<Check size={14} />}
            >
              Generate MCP server
            </Button>
            <p className="text-center text-[10.5px] leading-relaxed text-faint">
              Relay writes real files, installs the official MCP SDK, and compiles with TypeScript.
            </p>

            <Button variant="ghost" size="sm" className="w-full" onClick={onBack} icon={<ArrowLeft size={12} />}>
              Back to tools
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
