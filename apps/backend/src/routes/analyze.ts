import { Router } from "express";
import { z } from "zod";
import { analyzeApiSource, analyzeOpenApi, SpecParseError, UnsafeUrlError } from "@relay/api-analyzer";
import {
  inspectSession,
  navigateSession,
  openBrowserSession,
  type SessionDescriptor,
} from "@relay/website-analyzer";
import { addActivity, getSession, getSettings, updateSession } from "../db.js";
import { AppError, asyncHandler } from "../errors.js";
import { appendJobDetail, createJob, failJob, succeedJob, updateStep } from "../jobs.js";

export const analyzeRouter = Router();

function friendlyMessage(error: unknown): string {
  if (error instanceof SpecParseError || error instanceof UnsafeUrlError) return error.message;
  if (error instanceof Error) return error.message;
  return "Analysis failed.";
}

function browserOptions() {
  return { channel: getSettings().browserChannel, headless: false };
}

analyzeRouter.post(
  "/analyze/openapi",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        text: z.string().max(12_000_000).optional(),
        url: z.string().max(2000).optional(),
        baseUrl: z.string().max(2000).optional(),
        fileName: z.string().max(255).optional(),
      })
      .parse(req.body);
    if (!body.text?.trim() && !body.url?.trim()) {
      throw new AppError("Upload a file or provide an OpenAPI URL.", 422, "missing_spec");
    }

    const job = createJob("analysis", "Analyzing OpenAPI document", [
      { id: "read", label: "Read the document" },
      { id: "refs", label: "Resolve references" },
      { id: "operations", label: "Discover endpoints" },
      { id: "schemas", label: "Build input schemas" },
    ]);

    void (async () => {
      try {
        updateStep(job.id, "read", {
          status: "running",
          detail: body.fileName ? `Uploaded file: ${body.fileName}` : body.url,
        });
        const analysis = await analyzeOpenApi({
          specText: body.text,
          url: body.url,
          baseUrl: body.baseUrl,
          allowPrivate: getSettings().allowPrivateNetworkSpecs,
        });
        updateStep(job.id, "read", {
          status: "done",
          detail: `${analysis.title}${analysis.version ? ` · v${analysis.version}` : ""}`,
        });
        updateStep(job.id, "refs", {
          status: "done",
          detail: analysis.operations.length
            ? "Local and safe remote references resolved."
            : "No operations to resolve.",
        });
        updateStep(job.id, "operations", {
          status: "done",
          detail: `${analysis.operations.length} operations found across ${new Set(analysis.operations.map((op) => op.path)).size} paths.`,
        });
        updateStep(job.id, "schemas", {
          status: "done",
          detail: `${analysis.operations.length} MCP tool candidates generated.`,
        });
        addActivity({
          type: "generation",
          status: "info",
          title: `Analyzed ${analysis.title}`,
          message: `${analysis.operations.length} endpoints discovered.`,
          meta: { source: "openapi", fileName: body.fileName },
        });
        succeedJob(job.id, analysis);
      } catch (error) {
        failJob(job.id, friendlyMessage(error));
      }
    })();

    res.status(202).json({ job });
  }),
);

analyzeRouter.post(
  "/analyze/api",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        url: z.string().max(2000).optional(),
        baseUrl: z.string().max(2000).optional(),
      })
      .parse(req.body);
    if (!body.url?.trim() && !body.baseUrl?.trim()) {
      throw new AppError("Enter an API documentation URL or base URL.", 422, "missing_url");
    }

    const job = createJob("analysis", "Reading API documentation", [
      { id: "fetch", label: "Fetch API documentation" },
      { id: "parse", label: "Look for an OpenAPI document" },
      { id: "operations", label: "Discover operations" },
      { id: "prepare", label: "Prepare tool candidates" },
    ]);

    void (async () => {
      try {
        updateStep(job.id, "fetch", { status: "running", detail: body.url ?? body.baseUrl });
        const analysis = await analyzeApiSource({
          url: body.url,
          baseUrl: body.baseUrl,
          allowPrivate: getSettings().allowPrivateNetworkSpecs,
        });
        updateStep(job.id, "fetch", { status: "done", detail: analysis.baseUrl ?? "No base URL detected." });
        updateStep(job.id, "parse", {
          status: "done",
          detail:
            analysis.kind === "openapi"
              ? "A valid OpenAPI document was found."
              : "No OpenAPI document was found. Manual endpoint setup is available.",
        });
        updateStep(job.id, "operations", {
          status: "done",
          detail:
            analysis.operations.length > 0
              ? `${analysis.operations.length} operations discovered.`
              : "No endpoint metadata was available without a specification.",
        });
        for (const warning of analysis.warnings) {
          appendJobDetail(job.id, "prepare", warning);
        }
        updateStep(job.id, "prepare", {
          status: "done",
          detail:
            analysis.operations.length > 0
              ? `${analysis.operations.length} tool candidates ready.`
              : "Add endpoints manually in the next step.",
        });
        addActivity({
          type: "generation",
          status: analysis.operations.length ? "info" : "warning",
          title: `Read API source ${analysis.title}`,
          message: analysis.operations.length
            ? `${analysis.operations.length} operations found.`
            : "No OpenAPI document found; manual definition is required.",
        });
        succeedJob(job.id, analysis);
      } catch (error) {
        failJob(job.id, friendlyMessage(error));
      }
    })();

    res.status(202).json({ job });
  }),
);

analyzeRouter.post(
  "/analyze/website",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        sessionId: z.string().min(1).max(100),
        url: z.string().min(1).max(2000),
      })
      .parse(req.body);
    const session = getSession(body.sessionId);
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");

    const descriptor: SessionDescriptor = {
      id: session.id,
      name: session.name,
      profilePath: session.profilePath,
    };

    const job = createJob("analysis", "Inspecting website", [
      { id: "open", label: "Open the managed browser" },
      { id: "navigate", label: "Navigate to the page" },
      { id: "inspect", label: "Read visible interactive elements" },
      { id: "candidates", label: "Prepare action candidates" },
    ]);

    void (async () => {
      try {
        updateStep(job.id, "open", { status: "running", detail: `Session: ${session.name}` });
        await openBrowserSession(descriptor, browserOptions());
        updateStep(job.id, "open", {
          status: "done",
          detail: `${getSettings().browserChannel === "chrome" ? "Google Chrome" : "Chromium"} is open. You can sign in in that window; Relay never reads your credentials.`,
        });
        updateStep(job.id, "navigate", { status: "running", detail: body.url });
        const navigated = await navigateSession(descriptor, body.url, browserOptions());
        updateStep(job.id, "navigate", { status: "done", detail: navigated.title || navigated.url });
        updateStep(job.id, "inspect", { status: "running" });
        const inspection = await inspectSession(descriptor, body.url, browserOptions());
        updateSession(session.id, { currentUrl: inspection.url });
        updateStep(job.id, "inspect", {
          status: "done",
          detail: `${inspection.elements.length} interactive elements and ${inspection.forms.length} forms observed.`,
        });
        updateStep(job.id, "candidates", {
          status: "done",
          detail: `${inspection.elements.length} candidate actions. These are observations, not inferred intent.`,
        });
        addActivity({
          type: "browser.inspected",
          status: "success",
          title: `Inspected ${inspection.title || body.url}`,
          message: `${inspection.elements.length} elements · session ${session.name}`,
          meta: { sessionId: session.id, url: inspection.url },
        });
        succeedJob(job.id, inspection);
      } catch (error) {
        updateSession(session.id, { currentUrl: body.url });
        addActivity({
          type: "browser.inspected",
          status: "error",
          title: "Website inspection failed",
          message: friendlyMessage(error).slice(0, 300),
          meta: { sessionId: session.id, url: body.url },
        });
        failJob(job.id, friendlyMessage(error));
      }
    })();

    res.status(202).json({ job });
  }),
);
