import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Copy,
  FolderOpen,
  Loader2,
  RefreshCw,
  Rocket,
  Terminal,
  Wrench,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { queryKeys } from "../../hooks/use-app-data";
import { useJob } from "../../hooks/use-job";
import { useToast } from "../../hooks/use-toast";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, Notice, PageHeader } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { CodeBlock } from "../../components/ui/code-block";
import { JobProgress } from "../../components/job-progress";
import { WizardStepper } from "./stepper";
import { SourceStep } from "./source-step";
import { ConnectStep } from "./connect-step";
import { ToolsStep } from "./tools-step";
import { ReviewStep } from "./review-step";
import { initialWizardState, type WizardState, type WizardStep } from "./wizard-types";

export function CreatePage() {
  const [searchParams] = useSearchParams();
  const autoDemo = searchParams.get("demo") === "1";
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const requestedSource = searchParams.get("source");
  const requestedSession = searchParams.get("session") ?? "";
  const [state, setState] = useState<WizardState>(() => {
    if (requestedSource === "website" || requestedSource === "api" || requestedSource === "openapi") {
      return {
        ...initialWizardState,
        sourceType: requestedSource,
        sessionId: requestedSource === "website" ? requestedSession : "",
        authType: requestedSource === "website" ? "browser" : "none",
      };
    }
    return { ...initialWizardState };
  });
  const [step, setStep] = useState<WizardStep>(requestedSource || autoDemo ? "connect" : "source");
  const [jobId, setJobId] = useState<string | null>(null);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [jobFinished, setJobFinished] = useState(false);

  const patch = useCallback((value: Partial<WizardState>) => {
    setState((current) => ({ ...current, ...value }));
  }, []);

  const { data: jobData } = useJob(jobId);
  const job = jobData?.job;

  useEffect(() => {
    if (!job || jobFinished) return;
    if (job.status === "succeeded" || job.status === "failed") {
      setJobFinished(true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap });
    }
  }, [job, jobFinished, queryClient]);

  const chooseSource = (sourceType: WizardState["sourceType"]) => {
    setState((current) => ({
      ...initialWizardState,
      name: current.name,
      installDependencies: current.installDependencies,
      timeoutMs: current.timeoutMs,
      sourceType,
      authType: sourceType === "website" ? "browser" : "none",
    }));
  };

  const furthest = useMemo(() => {
    if (state.tools.length > 0) return 3;
    if (state.analysis || state.inspection || state.sourceType === "api") return 2;
    return 1;
  }, [state.tools.length, state.analysis, state.inspection, state.sourceType]);

  const generate = useMutation({
    mutationFn: () =>
      api.projects.generate({
        name: state.name.trim(),
        description: state.description.trim(),
        sourceType: state.sourceType,
        sourceUrl: state.sourceUrl || state.inspection?.url || state.analysis?.baseUrl,
        config: {
          auth: {
            type: state.sourceType === "website" ? "browser" : state.authType,
            headerName: state.authHeaderName.trim() || undefined,
          },
          baseUrl: state.sourceType === "website" ? undefined : state.baseUrl.trim(),
          timeoutMs: state.timeoutMs,
          browserSessionId: state.sourceType === "website" ? state.sessionId : undefined,
          browserSessionName: undefined,
          sourceDocumentUrl: state.analysis?.baseUrl,
        },
        tools: state.tools,
        authValue: state.sourceType === "website" ? undefined : state.authValue.trim() || undefined,
        headersJson: state.sourceType === "website" ? undefined : state.headersJson.trim() || undefined,
        installDependencies: state.installDependencies,
      }),
    onSuccess: (result) => {
      setCreatedProjectId(result.projectId);
      setJobFinished(false);
      setJobId(result.job.id);
      queryClient.setQueryData(["job", result.job.id], { job: result.job });
      toast.info("Generating project", "Writing files, installing dependencies, and compiling.");
    },
    onError: (error: unknown) => {
      toast.error(
        "Could not start generation",
        error instanceof ApiError ? error.message : error instanceof Error ? error.message : undefined,
      );
    },
  });

  const generating = Boolean(jobId) && !jobFinished;
  const succeeded = jobFinished && job?.status === "succeeded";
  const failed = jobFinished && job?.status === "failed";

  if (jobId) {
    return (
      <div className="page-enter mx-auto max-w-[720px] space-y-5">
        <PageHeader
          title={succeeded ? "Your MCP server is ready" : failed ? "Generation failed" : "Generating your MCP server"}
          description={
            succeeded
              ? "The project was written, dependencies were installed, and TypeScript compiled. It is registered in Relay."
              : failed
                ? "Relay stopped at the failing step. The technical output is below."
                : "Relay is writing real files and building them. This can take a minute the first time."
          }
          actions={
            succeeded ? (
              <Badge tone="success" dot>
                Registered
              </Badge>
            ) : generating ? (
              <Badge tone="info" dot>
                Working
              </Badge>
            ) : (
              <Badge tone="danger" dot>
                Error
              </Badge>
            )
          }
        />

        <Card className="overflow-hidden">
          <CardHeader title={job?.title ?? "Preparing"} description={state.name} />
          <div className="p-4 sm:p-5">
            <JobProgress job={job} />
          </div>
          {succeeded ? (
            <div className="flex flex-wrap gap-2 border-t border-border bg-elevated/25 p-4">
              <Button
                variant="primary"
                icon={<Rocket size={14} />}
                onClick={() => navigate(`/mcps/${createdProjectId}`)}
              >
                Open the server
              </Button>
              <Button
                variant="secondary"
                icon={<Wrench size={14} />}
                onClick={() => navigate(`/mcps/${createdProjectId}?tab=test`)}
              >
                Test a tool
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setJobId(null);
                  setJobFinished(false);
                  setCreatedProjectId(null);
                  setState({ ...initialWizardState });
                  setStep("source");
                }}
              >
                Create another
              </Button>
            </div>
          ) : null}
          {failed ? (
            <div className="flex flex-wrap gap-2 border-t border-border bg-elevated/25 p-4">
              <Button
                variant="secondary"
                icon={<FolderOpen size={14} />}
                onClick={() => createdProjectId && navigate(`/mcps/${createdProjectId}`)}
              >
                Open the project
              </Button>
              <Button
                variant="ghost"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setJobId(null);
                  setJobFinished(false);
                  setStep("review");
                }}
              >
                Back to review
              </Button>
            </div>
          ) : null}
        </Card>

        {succeeded ? (
          <Card className="overflow-hidden">
            <CardHeader
              title="Next: connect your assistant"
              description="Relay can write a Claude Desktop config for you, or copy a snippet for any MCP client."
            />
            <div className="space-y-3 p-4 sm:p-5">
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ["1", "Open the server", "Review tools, logs, and settings."],
                  ["2", "Test a tool", "Relay spawns the built server and calls it for real."],
                  ["3", "Connect", "Add it to Claude Desktop or copy the JSON."],
                ].map(([index, title, body]) => (
                  <div key={index} className="rounded-[9px] border border-border bg-elevated/30 p-3">
                    <span className="font-mono text-[10px] text-faint">{index}</span>
                    <p className="mt-0.5 text-[12.5px] font-medium text-ink">{title}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{body}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-[8px] border border-border bg-input/50 px-3 py-2">
                <Terminal size={13} className="shrink-0 text-faint" />
                <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted">
                  {(job?.result as { entryPath?: string } | undefined)?.entryPath ?? "dist/index.js"}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Copy size={12} />}
                  onClick={() => {
                    void navigator.clipboard.writeText(
                      (job?.result as { entryPath?: string } | undefined)?.entryPath ?? "",
                    );
                    toast.success("Entry path copied");
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {failed ? (
          <Notice tone="danger" title="What to check" icon={<CircleAlert size={14} />}>
            Generated projects use npm and TypeScript. Make sure npm is installed and the project folder is writable.
            The failed step above includes the exact command output.
          </Notice>
        ) : null}

        {generating ? (
          <div className="flex items-center gap-2 text-[11.5px] text-faint">
            <Loader2 size={12} className="animate-spin" />
            You can leave this page — generation continues in the background. The server will appear in My MCPs.
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        eyebrow={
          <Link to="/mcps" className="inline-flex items-center gap-1 text-[11.5px] text-faint hover:text-muted">
            <ArrowLeft size={11} /> My MCPs
          </Link>
        }
        title="Create MCP"
        description="Relay reads the source, builds a typed tool surface, and writes a standalone server you can inspect and keep."
      />

      <div className="rounded-[10px] border border-border bg-surface/60 px-3 py-2.5">
        <WizardStepper current={step} furthest={furthest} onJump={setStep} />
      </div>

      {step === "source" ? (
        <SourceStep value={state.sourceType} onChange={chooseSource} />
      ) : null}

      {step === "connect" ? <ConnectStep state={state} patch={patch} onContinue={() => setStep("tools")} autoDemo={autoDemo} /> : null}

      {step === "tools" ? <ToolsStep state={state} patch={patch} onContinue={() => setStep("review")} /> : null}

      {step === "review" ? (
        <ReviewStep
          state={state}
          patch={patch}
          onBack={() => setStep("tools")}
          onGenerate={() => generate.mutate()}
          submitting={generate.isPending}
        />
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <Button
          variant="ghost"
          onClick={() => {
            if (step === "source") navigate("/mcps");
            else if (step === "connect") setStep("source");
            else if (step === "tools") setStep("connect");
            else setStep("tools");
          }}
          icon={<ArrowLeft size={13} />}
        >
          {step === "source" ? "Cancel" : "Back"}
        </Button>
        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-faint sm:block">
            {step === "source" && "Choose where Relay should learn from."}
            {step === "connect" && "Nothing is generated until you review the tools."}
            {step === "tools" && "Select and tune exactly what the assistant can do."}
            {step === "review" && "Final check. Credentials never enter the source."}
          </span>
          {step === "source" ? (
            <Button variant="primary" onClick={() => setStep("connect")} iconRight={<ArrowRight size={13} />}>
              Continue
            </Button>
          ) : null}
          {step === "connect" ? (
            <Button
              variant="secondary"
              onClick={() => setStep("tools")}
              disabled={!state.analysis && !state.inspection && state.sourceType !== "api"}
              iconRight={<ArrowRight size={13} />}
            >
              Continue to tools
            </Button>
          ) : null}
        </div>
      </div>

      {state.tools.length > 0 && step === "connect" ? (
        <div className="flex items-center gap-2 text-[11.5px] text-faint">
          <CheckCircle2 size={12} className="text-success" />
          {state.tools.filter((tool) => tool.enabled).length} tools are ready from this source.
        </div>
      ) : null}
    </div>
  );
}
