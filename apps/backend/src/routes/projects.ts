import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import JSZip from "jszip";
import { z } from "zod";
import {
  slugify,
  type AuthType,
  type JsonSchema,
  type ProjectConfig,
  type RelayProject,
  type ToolDefinition,
} from "@relay/shared";
import { generateProject, connectionSnippet, claudeCodeCommand, defaultEntryPath } from "@relay/mcp-generator";
import {
  addToClaudeDesktop,
  buildProject,
  detectClients,
  hasBuiltEntry,
  hasInstalledDependencies,
  installDependencies,
  isProjectRunning,
  getRunningProcess,
  listRunningProcesses,
  revealInFileManager,
  startServer,
  stopServer,
  testTool,
} from "@relay/mcp-runtime";
import { paths, inside } from "../config.js";
import {
  addActivity,
  addServerLog,
  deleteProjectRow,
  deleteProjectSecrets,
  deleteSecret,
  findProjectBySlug,
  getProject,
  getSecret,
  getServerLogs,
  listProjects,
  listSecretStatus,
  saveSecret,
  updateProject,
  getSession,
  getSettings,
  insertProject,
} from "../db.js";
import { AppError, asyncHandler } from "../errors.js";
import { appendJobDetail, createJob, failJob, succeedJob, updateStep } from "../jobs.js";
import { buildConnectionEnv, buildRuntimeEnv } from "../runtime.js";
import { buildConnectionConfig } from "../connection.js";

const locatorSchema = z.object({
  by: z.enum(["role", "label", "placeholder", "text", "testid", "css"]),
  value: z.string().min(1).max(500),
  role: z.string().max(60).optional(),
  exact: z.boolean().optional(),
  nth: z.number().int().min(0).max(100).optional(),
});

const stepSchema = z
  .object({
    id: z.string().min(1).max(100),
    type: z.enum(["goto", "click", "fill", "press", "select", "waitForText", "assertText", "wait"]),
    label: z.string().max(200).optional(),
    locator: locatorSchema.optional(),
    value: z.string().max(4000).optional(),
    useParam: z.boolean().optional(),
    paramName: z.string().max(64).optional(),
    url: z.string().max(2000).optional(),
    timeoutMs: z.number().int().min(1000).max(120000).optional(),
  })
  .superRefine((step, ctx) => {
    if (["click", "fill", "press", "select"].includes(step.type) && !step.locator) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `A ${step.type} step needs a locator.` });
    }
    if (step.useParam && !step.paramName) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A parameterized step needs a parameter name." });
    }
    if (step.url) assertHttpUrl(step.url, "Step URL");
  });

const httpSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z
    .string()
    .min(1)
    .max(2000)
    .refine((value) => value.startsWith("/") && !/^[a-z]+:/i.test(value), "API paths must start with /."),
  baseUrl: z.string().max(2000).optional(),
  parameters: z.array(
    z.object({
      name: z.string().min(1).max(200),
      inputKey: z.string().max(80).optional(),
      in: z.enum(["path", "query", "header"]),
      required: z.boolean(),
      description: z.string().max(1000).optional(),
      schema: z.record(z.unknown()),
    }),
  ).max(100),
  bodyMode: z.enum(["none", "flattened", "nested"]),
  bodySchema: z.record(z.unknown()).optional(),
  bodyRequired: z.boolean().optional(),
  bodyContentType: z.string().max(200).optional(),
  bodyPropertyMap: z.record(z.string()).optional(),
  bodyRequiredKeys: z.array(z.string()).optional(),
  destructive: z.boolean(),
  paginated: z.boolean().optional(),
});

const browserSchema = z.object({
  startUrl: z.string().max(2000),
  steps: z.array(stepSchema).min(1).max(60),
  resultMode: z.enum(["text", "screenshot", "url"]),
  timeoutMs: z.number().int().min(1000).max(180000).optional(),
  sessionName: z.string().max(100).optional(),
});

const toolSchema = z
  .object({
    id: z.string().min(1).max(200),
    name: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Tool names may use letters, numbers, _ and -."),
    title: z.string().max(200).optional(),
    description: z.string().min(1).max(4000),
    source: z.enum(["api", "browser"]),
    inputSchema: z.record(z.unknown()),
    http: httpSchema.optional(),
    browser: browserSchema.optional(),
    enabled: z.boolean(),
    destructive: z.boolean().optional(),
    destructiveAcknowledged: z.boolean().optional(),
  })
  .superRefine((tool, ctx) => {
    if (tool.source === "api" && !tool.http) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "API tools need an HTTP definition." });
    }
    if (tool.source === "browser") {
      if (!tool.browser) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Browser tools need an action definition." });
      } else {
        assertHttpUrl(tool.browser.startUrl, "Browser tool start URL");
      }
    }
    if (tool.http?.baseUrl) assertHttpUrl(tool.http.baseUrl, "Tool base URL");
  });

const authSchema = z.object({
  type: z.enum(["none", "bearer", "apiKey", "basic", "custom", "browser"]),
  headerName: z.string().max(80).optional(),
  scheme: z.string().max(40).optional(),
  queryParam: z.string().max(80).optional(),
});

const configSchema = z.object({
  auth: authSchema,
  baseUrl: z.string().max(2000).optional(),
  timeoutMs: z.number().int().min(1000).max(300000).optional(),
  browserSessionId: z.string().max(100).optional(),
  browserSessionName: z.string().max(100).optional(),
  pagination: z.boolean().optional(),
  sourceDocumentUrl: z.string().max(2000).optional(),
});

const generateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().max(400).default(""),
  sourceType: z.enum(["website", "api", "openapi"]),
  sourceUrl: z.string().max(2000).optional(),
  config: configSchema,
  tools: z.array(toolSchema).min(1).max(250),
  authValue: z.string().max(20000).optional(),
  headersJson: z.string().max(20000).optional(),
  installDependencies: z.boolean().default(true),
});

function assertHttpUrl(value: string, label: string): void {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Protocol must be http or https.");
    }
    if (url.username || url.password) {
      throw new Error("Credentials must not be embedded in URLs.");
    }
  } catch (error) {
    throw new AppError(
      `${label} must be a valid http:// or https:// URL.`,
      422,
      "invalid_url",
      error instanceof Error ? error.message : undefined,
    );
  }
}

function sanitizeLog(message: string): string {
  return message
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/((?:api[-_]?key|token|password|authorization)\s*["']?\s*[:=]\s*["']?)([^\s"',}]+)/gi, "$1[redacted]")
    .slice(0, 4000);
}

function uniqueSlug(name: string): string {
  const base = slugify(name) || "mcp-server";
  let candidate = base;
  let index = 2;
  while (findProjectBySlug(candidate)) {
    candidate = `${base}-${index++}`.slice(0, 56);
  }
  return candidate;
}

export function decorateProject(project: RelayProject): RelayProject {
  if (!isProjectRunning(project.id)) return project;
  const running = getRunningProcess(project.id);
  return { ...project, status: "running", runStartedAt: running?.startedAt };
}

async function withSecretStatus(project: RelayProject): Promise<RelayProject> {
  const secrets = listSecretStatus(project.id);
  return {
    ...decorateProject(project),
    config: {
      ...project.config,
      auth: {
        ...project.config.auth,
        secretConfigured:
          secrets.some((secret) => secret.name === "auth") || secrets.some((secret) => secret.name === "headers"),
      },
    },
  };
}

async function runGenerationJob(
  jobId: string,
  project: RelayProject,
  install: boolean,
): Promise<void> {
  try {
    updateStep(jobId, "validate", {
      status: "done",
      detail: `${project.tools.filter((tool) => tool.enabled).length} tools selected.`,
    });

    updateStep(jobId, "write", { status: "running" });
    await mkdir(project.projectPath, { recursive: true });
    const generated = await generateProject({
      projectId: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      sourceType: project.sourceType,
      config: project.config,
      tools: project.tools,
      projectPath: project.projectPath,
      entryPath: project.entryPath,
    });
    updateStep(jobId, "write", {
      status: "done",
      detail: `${generated.files.length} files written to ${project.projectPath}`,
    });

    if (install) {
      updateStep(jobId, "install", { status: "running" });
      await installDependencies(project.projectPath, (line) => {
        appendJobDetail(jobId, "install", line.slice(0, 300));
      });
      updateStep(jobId, "install", { status: "done", detail: "Dependencies installed." });

      updateStep(jobId, "build", { status: "running" });
      await buildProject(project.projectPath, (line) => {
        appendJobDetail(jobId, "build", line.slice(0, 300));
      });
      updateStep(jobId, "build", { status: "done", detail: "TypeScript compiled to dist/." });
    } else {
      updateStep(jobId, "install", {
        status: "skipped",
        detail: "Dependency install was skipped. Use Install dependencies on the project before starting it.",
      });
      updateStep(jobId, "build", {
        status: "skipped",
        detail: "Build skipped because dependencies were not installed.",
      });
    }

    updateStep(jobId, "register", {
      status: "done",
      detail: "Server registered in Relay.",
    });
    const updated = updateProject(project.id, { status: "ready" });
    if (!updated) throw new AppError("The project disappeared during generation.", 500);

    addActivity({
      type: "generation",
      status: "success",
      title: `Generated ${project.name}`,
      message: `${project.tools.filter((tool) => tool.enabled).length} tools · ${project.projectPath}`,
      projectId: project.id,
      meta: { slug: project.slug, install },
    });
    succeedJob(jobId, { projectId: project.id, entryPath: project.entryPath, built: install });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Generation failed.";
    updateProject(project.id, { status: "error" });
    addActivity({
      type: "generation",
      status: "error",
      title: `Generation failed for ${project.name}`,
      message: message.slice(0, 300),
      projectId: project.id,
    });
    console.error("[relay] Generation failed:", message);
    failJob(jobId, message);
  }
}

async function runBuildJob(jobId: string, project: RelayProject, installFirst: boolean): Promise<void> {
  try {
    if (installFirst) {
      updateStep(jobId, "install", { status: "running" });
      await installDependencies(project.projectPath, (line) => {
        appendJobDetail(jobId, "install", line.slice(0, 300));
      });
      updateStep(jobId, "install", { status: "done", detail: "Dependencies installed." });
    } else {
      updateStep(jobId, "install", { status: "skipped", detail: "Dependencies were already installed." });
    }
    updateStep(jobId, "build", { status: "running" });
    await buildProject(project.projectPath, (line) => {
      appendJobDetail(jobId, "build", line.slice(0, 300));
    });
    updateStep(jobId, "build", { status: "done", detail: "Build complete." });
    updateProject(project.id, { status: "ready" });
    addActivity({
      type: "generation",
      status: "success",
      title: `Built ${project.name}`,
      message: "The generated server compiled successfully.",
      projectId: project.id,
    });
    succeedJob(jobId, { projectId: project.id, built: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Build failed.";
    updateProject(project.id, { status: "error" });
    addActivity({
      type: "generation",
      status: "error",
      title: `Build failed for ${project.name}`,
      message: message.slice(0, 300),
      projectId: project.id,
    });
    failJob(jobId, message);
  }
}

export const projectsRouter = Router();

projectsRouter.get(
  "/projects",
  asyncHandler(async (_req, res) => {
    res.json({ projects: listProjects().map(decorateProject) });
  }),
);

projectsRouter.post(
  "/projects/generate",
  asyncHandler(async (req, res) => {
    const body = generateSchema.parse(req.body);
    const settings = getSettings();

    const enabled = body.tools.filter((tool) => tool.enabled);
    if (!enabled.length) {
      throw new AppError("Select at least one tool before generating.", 422, "no_tools");
    }
    for (const tool of enabled) {
      if (tool.destructive && !tool.destructiveAcknowledged) {
        throw new AppError(
          `Confirm the destructive action "${tool.name}" before generating.`,
          422,
          "destructive_unacknowledged",
        );
      }
      if (body.sourceType === "website" && tool.source !== "browser") {
        throw new AppError("Website projects can only contain browser actions.", 422, "tool_source_mismatch");
      }
      if (body.sourceType !== "website" && tool.source !== "api") {
        throw new AppError("API projects can only contain HTTP tools.", 422, "tool_source_mismatch");
      }
    }

    if (body.config.baseUrl) assertHttpUrl(body.config.baseUrl, "API base URL");
    const config: ProjectConfig = { ...body.config, auth: { ...body.config.auth } };
    if (body.sourceType !== "website") {
      const toolBase = enabled.find((tool) => tool.http?.baseUrl)?.http?.baseUrl;
      config.baseUrl = config.baseUrl || toolBase;
      if (!config.baseUrl) {
        throw new AppError(
          "Set an API base URL before generating this server.",
          422,
          "base_url_missing",
        );
      }
      assertHttpUrl(config.baseUrl, "API base URL");
    }
    if (body.sourceType === "website") {
      if (!config.browserSessionId) {
        throw new AppError("Choose a browser session for this website project.", 422, "session_missing");
      }
      if (!getSession(config.browserSessionId)) {
        throw new AppError("That browser session no longer exists.", 422, "session_missing");
      }
    }

    const id = randomUUID();
    const slug = uniqueSlug(body.name);
    const projectPath = path.join(settings.projectDirectory, `${slug}-${id.slice(0, 6)}`);
    const entryPath = defaultEntryPath(projectPath);
    const now = new Date().toISOString();

    const project: RelayProject = {
      id,
      name: body.name,
      slug,
      description: body.description,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl,
      status: body.installDependencies ? "installing" : "ready",
      transport: "stdio",
      projectPath,
      entryPath,
      config,
      tools: body.tools,
      toolCount: body.tools.length,
      enabledToolCount: enabled.length,
      createdAt: now,
      updatedAt: now,
    };

    if (body.authValue?.trim()) {
      await saveSecret(id, "auth", body.authValue.trim());
    }
    if (body.headersJson?.trim()) {
      try {
        const parsed = JSON.parse(body.headersJson);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Headers must be a JSON object.");
        }
      } catch (error) {
        throw new AppError(
          "Custom headers must be a JSON object of string values.",
          422,
          "invalid_headers",
          error instanceof Error ? error.message : undefined,
        );
      }
      await saveSecret(id, "headers", body.headersJson.trim());
    }
    const authType = config.auth.type;
    if ((authType === "bearer" || authType === "apiKey" || authType === "basic" || authType === "custom") && !listSecretStatus(id).length) {
      throw new AppError(
        "This authentication type needs a credential. Enter it before generating, or choose a different auth type.",
        422,
        "credential_required",
      );
    }

    config.auth.secretConfigured = listSecretStatus(id).length > 0;
    project.config = config;
    try {
      await mkdir(settings.projectDirectory, { recursive: true });
    } catch {
      throw new AppError(
        `Relay cannot write to the project directory ${settings.projectDirectory}. Choose another folder in Settings.`,
        500,
        "project_dir_unwritable",
      );
    }
    // Make sure a conflicting path is never overwritten.
    try {
      await stat(projectPath);
      throw new AppError("A folder with this project name already exists. Choose a different name.", 409, "path_exists");
    } catch (error) {
      if (error instanceof AppError) throw error;
      // ENOENT is expected.
    }

    const created = insertProject(project);
    const job = createJob("generation", `Generating ${project.name}`, [
      { id: "validate", label: "Validate configuration" },
      { id: "write", label: "Write MCP project files" },
      { id: "install", label: "Install generated dependencies" },
      { id: "build", label: "Compile TypeScript" },
      { id: "register", label: "Register server in Relay" },
    ]);

    addActivity({
      type: "project.created",
      status: "info",
      title: `Creating ${project.name}`,
      message: `${enabled.length} tools from ${project.sourceType === "website" ? "a website" : "an API"}.`,
      projectId: project.id,
    });

    void runGenerationJob(job.id, created, body.installDependencies);
    res.status(202).json({ job, projectId: project.id });
  }),
);

projectsRouter.get(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    res.json({ project: await withSecretStatus(project) });
  }),
);

projectsRouter.patch(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");

    const schema = z.object({
      name: z.string().trim().min(2).max(60).optional(),
      description: z.string().max(400).optional(),
      config: configSchema.optional(),
      tools: z.array(toolSchema).min(1).max(250).optional(),
      authValue: z.string().max(20000).optional(),
      headersJson: z.string().max(20000).optional(),
      regenerate: z.boolean().default(true),
    });
    const body = schema.parse(req.body);

    if (body.name && body.name !== project.name && findProjectBySlug(slugify(body.name))) {
      throw new AppError("Another project already uses a similar name. Choose a different name.", 409, "slug_conflict");
    }

    if (body.authValue !== undefined) {
      if (body.authValue.trim()) await saveSecret(project.id, "auth", body.authValue.trim());
      else deleteSecret(project.id, "auth");
    }
    if (body.headersJson !== undefined) {
      if (body.headersJson.trim()) {
        try {
          JSON.parse(body.headersJson);
        } catch {
          throw new AppError("Custom headers must be valid JSON.", 422, "invalid_headers");
        }
        await saveSecret(project.id, "headers", body.headersJson.trim());
      } else {
        deleteSecret(project.id, "headers");
      }
    }

    if (body.tools) {
      for (const tool of body.tools.filter((item) => item.enabled)) {
        if (tool.destructive && !tool.destructiveAcknowledged) {
          throw new AppError(
            `Confirm the destructive action "${tool.name}" before saving.`,
            422,
            "destructive_unacknowledged",
          );
        }
      }
    }

    const config = body.config
      ? { ...project.config, ...body.config, auth: { ...body.config.auth } }
      : project.config;
    if (config.baseUrl) assertHttpUrl(config.baseUrl, "API base URL");

    const updated = updateProject(project.id, {
      name: body.name,
      description: body.description,
      config,
      tools: body.tools,
    });
    if (!updated) throw new AppError("The project could not be updated.", 500);

    const toolsChanged = Boolean(body.tools);
    const configChanged = Boolean(body.config);
    let jobId: string | undefined;
    if (body.regenerate && (toolsChanged || configChanged)) {
      const job = createJob("generation", `Updating ${updated.name}`, [
        { id: "write", label: "Rewrite MCP project files" },
        { id: "install", label: "Check dependencies" },
        { id: "build", label: "Compile TypeScript" },
        { id: "register", label: "Update registration" },
      ]);
      jobId = job.id;
      void (async () => {
        try {
          updateStep(job.id, "write", { status: "running" });
          await generateProject({
            projectId: updated.id,
            name: updated.name,
            slug: updated.slug,
            description: updated.description,
            sourceType: updated.sourceType,
            config: updated.config,
            tools: updated.tools,
            projectPath: updated.projectPath,
            entryPath: updated.entryPath,
          });
          updateStep(job.id, "write", { status: "done", detail: "Files rewritten." });
          const installed = await hasInstalledDependencies(updated.projectPath);
          if (installed) {
            updateStep(job.id, "install", { status: "done", detail: "Dependencies already present." });
            updateStep(job.id, "build", { status: "running" });
            await buildProject(updated.projectPath);
            updateStep(job.id, "build", { status: "done", detail: "Build complete." });
          } else {
            updateStep(job.id, "install", {
              status: "skipped",
              detail: "Dependencies are not installed yet.",
            });
            updateStep(job.id, "build", {
              status: "skipped",
              detail: "Install dependencies to compile the updated project.",
            });
          }
          updateStep(job.id, "register", { status: "done", detail: "Project updated." });
          updateProject(updated.id, { status: "ready" });
          addActivity({
            type: "project.updated",
            status: "success",
            title: `Updated ${updated.name}`,
            message: "Tools and settings were saved.",
            projectId: updated.id,
          });
          succeedJob(job.id, { projectId: updated.id, built: installed });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Update failed.";
          updateProject(updated.id, { status: "error" });
          addActivity({
            type: "project.updated",
            status: "error",
            title: `Update failed for ${updated.name}`,
            message: message.slice(0, 300),
            projectId: updated.id,
          });
          failJob(job.id, message);
        }
      })();
    }

    res.json({ project: await withSecretStatus(updated), jobId });
  }),
);

projectsRouter.delete(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const removeFiles = String(req.query.removeFiles ?? "true") !== "false";
    if (isProjectRunning(project.id)) await stopServer(project.id);

    if (removeFiles) {
      const allowed = inside(paths.home, project.projectPath) || inside(getSettings().projectDirectory, project.projectPath);
      if (!allowed) {
        throw new AppError(
          "Relay will not delete that folder because it is outside its managed locations. Remove it manually if needed.",
          409,
          "unsafe_delete",
        );
      }
      await rm(project.projectPath, { recursive: true, force: true });
    }

    deleteProjectRow(project.id);
    addActivity({
      type: "project.deleted",
      status: "warning",
      title: `Deleted ${project.name}`,
      message: removeFiles ? "Project files and registration were removed." : "Registration removed; files were kept.",
    });
    res.json({ ok: true });
  }),
);

projectsRouter.get(
  "/projects/:id/logs",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const limit = Number(req.query.limit ?? 300);
    res.json({ logs: getServerLogs(project.id, limit) });
  }),
);

projectsRouter.post(
  "/projects/:id/start",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    if (isProjectRunning(project.id)) {
      res.json({ status: "running", process: getRunningProcess(project.id) });
      return;
    }
    if (!(await hasBuiltEntry(project.entryPath))) {
      throw new AppError(
        "The server has not been built yet. Install dependencies and build it first.",
        409,
        "build_required",
      );
    }
    const settings = getSettings();
    const { env, warnings } = await buildRuntimeEnv(project, settings);

    const processInfo = await startServer({
      projectId: project.id,
      cwd: project.projectPath,
      entryPath: project.entryPath,
      env,
      onLog: (log) => {
        addServerLog(project.id, log.stream, sanitizeLog(log.message));
      },
      onExit: (code, expected) => {
        updateProject(project.id, { status: expected ? "ready" : "error" });
        if (!expected) {
          addActivity({
            type: "server.crashed",
            status: "error",
            title: `${project.name} exited unexpectedly`,
            message: `Exit code ${code ?? "unknown"}. Check the server logs.`,
            projectId: project.id,
          });
        }
      },
    });
    updateProject(project.id, { status: "running" });
    addActivity({
      type: "server.started",
      status: "success",
      title: `Started ${project.name}`,
      message: `stdio process${processInfo.pid ? ` · PID ${processInfo.pid}` : ""}`,
      projectId: project.id,
    });
    res.json({ status: "running", process: processInfo, warnings });
  }),
);

projectsRouter.post(
  "/projects/:id/stop",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const stopped = await stopServer(project.id);
    updateProject(project.id, { status: "ready" });
    if (stopped) {
      addActivity({
        type: "server.stopped",
        status: "info",
        title: `Stopped ${project.name}`,
        projectId: project.id,
      });
    }
    res.json({ status: "stopped", stopped });
  }),
);

projectsRouter.post(
  "/projects/:id/restart",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    await stopServer(project.id);
    if (!(await hasBuiltEntry(project.entryPath))) {
      throw new AppError("The server has not been built yet.", 409, "build_required");
    }
    const settings = getSettings();
    const { env, warnings } = await buildRuntimeEnv(project, settings);
    const processInfo = await startServer({
      projectId: project.id,
      cwd: project.projectPath,
      entryPath: project.entryPath,
      env,
      onLog: (log) => addServerLog(project.id, log.stream, sanitizeLog(log.message)),
      onExit: (code, expected) => {
        updateProject(project.id, { status: expected ? "ready" : "error" });
        if (!expected) {
          addActivity({
            type: "server.crashed",
            status: "error",
            title: `${project.name} exited unexpectedly`,
            message: `Exit code ${code ?? "unknown"}.`,
            projectId: project.id,
          });
        }
      },
    });
    updateProject(project.id, { status: "running" });
    addActivity({
      type: "server.started",
      status: "success",
      title: `Restarted ${project.name}`,
      projectId: project.id,
    });
    res.json({ status: "running", process: processInfo, warnings });
  }),
);

projectsRouter.post(
  "/projects/:id/install",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    if (isProjectRunning(project.id)) {
      throw new AppError("Stop the server before reinstalling dependencies.", 409, "server_running");
    }
    const job = createJob("generation", `Installing dependencies for ${project.name}`, [
      { id: "install", label: "Install generated dependencies" },
      { id: "build", label: "Compile TypeScript" },
    ]);
    updateProject(project.id, { status: "installing" });
    void runBuildJob(job.id, project, true);
    res.status(202).json({ job });
  }),
);

projectsRouter.post(
  "/projects/:id/rebuild",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    if (isProjectRunning(project.id)) {
      throw new AppError("Stop the server before rebuilding.", 409, "server_running");
    }
    const job = createJob("generation", `Building ${project.name}`, [
      { id: "install", label: "Check dependencies" },
      { id: "build", label: "Compile TypeScript" },
    ]);
    void runBuildJob(job.id, project, false);
    res.status(202).json({ job });
  }),
);

projectsRouter.post(
  "/projects/:id/test",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const body = z
      .object({
        toolName: z.string().min(1).max(64),
        arguments: z.record(z.unknown()).default({}),
      })
      .parse(req.body);
    const tool = project.tools.find((item) => item.name === body.toolName);
    if (!tool) throw new AppError("That tool is not part of this server.", 404, "tool_not_found");
    if (!tool.enabled) throw new AppError("Enable this tool before testing it.", 422, "tool_disabled");
    if (!(await hasBuiltEntry(project.entryPath))) {
      throw new AppError(
        "The server is not built. Install dependencies and build the project before testing.",
        409,
        "build_required",
      );
    }
    if (project.config.auth.type !== "none" && project.config.auth.type !== "browser") {
      const secret =
        (await getSecret(project.id, "auth")) || (await getSecret(project.id, "headers"));
      if (!secret) {
        throw new AppError(
          "No credential is stored for this server. Add one in project settings before testing.",
          409,
          "credential_missing",
        );
      }
    }

    const settings = getSettings();
    const { env } = await buildRuntimeEnv(project, settings);
    const result = await testTool({
      entryPath: project.entryPath,
      cwd: project.projectPath,
      env,
      toolName: tool.name,
      args: body.arguments,
      timeoutMs: project.config.timeoutMs ?? settings.defaultTimeoutMs,
    });

    updateProject(project.id, {
      lastTestedAt: result.testedAt,
      lastTestStatus: result.ok ? "success" : "error",
    });
    addActivity({
      type: result.ok ? "tool.executed" : "tool.failed",
      status: result.ok ? "success" : "error",
      title: `${result.ok ? "Called" : "Failed"} ${tool.name}`,
      message: result.ok ? `${result.durationMs}ms` : (result.error ?? "Tool call failed").slice(0, 300),
      projectId: project.id,
      meta: { toolName: tool.name, durationMs: result.durationMs, ok: result.ok },
    });
    addServerLog(
      project.id,
      "system",
      `Test call: ${tool.name} ${result.ok ? "succeeded" : "failed"} in ${result.durationMs}ms.`,
    );
    if (result.stderrTail) {
      addServerLog(project.id, "stderr", sanitizeLog(result.stderrTail));
    }
    res.json({ result, project: await withSecretStatus(getProject(project.id)!) });
  }),
);

projectsRouter.get(
  "/projects/:id/connect",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const clients = await detectClients();
    const connection = await buildConnectionConfig(project, false);
    res.json({
      entryPath: project.entryPath,
      projectPath: project.projectPath,
      slug: project.slug,
      config: connection.config,
      claudeCode: claudeCodeCommand(project.slug, project.entryPath),
      clients,
      note:
        project.config.auth.type !== "none" && project.config.auth.type !== "browser"
          ? "The config includes placeholder environment values. Replace them with your credential, or let Relay add the stored credential when configuring Claude Desktop."
          : project.sourceType === "website"
            ? "The config points at the browser profile configured for this project. Close the matching Relay browser session while the generated server is running."
            : undefined,
    });
  }),
);

projectsRouter.post(
  "/projects/:id/connect/claude-desktop",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const body = z
      .object({ confirm: z.literal(true), includeCredentials: z.boolean().default(false) })
      .parse(req.body);

    const connection = await buildConnectionEnv(project, body.includeCredentials);
    const needsCredential =
      project.config.auth.type === "bearer" ||
      project.config.auth.type === "apiKey" ||
      project.config.auth.type === "basic" ||
      project.config.auth.type === "custom";
    if (needsCredential && !body.includeCredentials) {
      throw new AppError(
        "This server needs a credential. Enable “Include stored credential” so the client config can authenticate, or copy the snippet and add it yourself.",
        422,
        "credential_not_included",
      );
    }

    const env = Object.fromEntries(Object.entries(connection.env).filter(([, value]) => value));
    const written = await addToClaudeDesktop({
      slug: project.slug,
      entryPath: project.entryPath,
      env,
    });
    addActivity({
      type: "security.action",
      status: "info",
      title: "Updated Claude Desktop configuration",
      message: `${project.name} was added to ${written.configPath}. A backup was created.`,
      projectId: project.id,
      meta: { includeCredentials: body.includeCredentials },
    });
    res.json(written);
  }),
);

projectsRouter.post(
  "/projects/:id/open-folder",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    try {
      await stat(project.projectPath);
    } catch {
      throw new AppError("The project folder no longer exists on disk.", 404, "folder_missing");
    }
    revealInFileManager(project.projectPath);
    res.json({ ok: true });
  }),
);

projectsRouter.get(
  "/projects/:id/export",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const zip = new JSZip();

    async function walk(directory: string, relative: string): Promise<void> {
      const entries = await readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        const absolute = path.join(directory, entry.name);
        const rel = path.join(relative, entry.name);
        if (entry.isDirectory()) {
          await walk(absolute, rel);
        } else if (entry.isFile()) {
          zip.file(rel.replace(/\\/g, "/"), await readFileBuffer(absolute));
        }
      }
    }

    await walk(project.projectPath, "");
    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${project.slug}-mcp.zip"`);
    res.send(buffer);
  }),
);

async function readFileBuffer(target: string): Promise<Buffer> {
  const { readFile } = await import("node:fs/promises");
  return readFile(target);
}

projectsRouter.get(
  "/projects/:id/secrets",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    res.json({
      secrets: listSecretStatus(project.id).map((secret) => ({
        name: secret.name,
        updatedAt: secret.updatedAt,
      })),
      auth: project.config.auth,
    });
  }),
);

projectsRouter.put(
  "/projects/:id/auth",
  asyncHandler(async (req, res) => {
    const project = getProject(String(req.params.id));
    if (!project) throw new AppError("That MCP server does not exist.", 404, "project_not_found");
    const body = z
      .object({
        type: z.enum(["none", "bearer", "apiKey", "basic", "custom", "browser"]),
        headerName: z.string().max(80).optional(),
        value: z.string().max(20000).optional(),
        headersJson: z.string().max(20000).optional(),
      })
      .parse(req.body);

    if (body.value?.trim()) await saveSecret(project.id, "auth", body.value.trim());
    if (body.value === "") deleteSecret(project.id, "auth");
    if (body.headersJson !== undefined) {
      if (body.headersJson.trim()) {
        try {
          JSON.parse(body.headersJson);
        } catch {
          throw new AppError("Custom headers must be valid JSON.", 422, "invalid_headers");
        }
        await saveSecret(project.id, "headers", body.headersJson.trim());
      } else {
        deleteSecret(project.id, "headers");
      }
    }
    const auth = {
      type: body.type as AuthType,
      headerName: body.headerName,
      scheme: project.config.auth.scheme,
      secretConfigured: listSecretStatus(project.id).length > 0,
    };
    const updated = updateProject(project.id, {
      config: { ...project.config, auth },
    });
    if (!updated) throw new AppError("The project could not be updated.", 500);
    addActivity({
      type: "settings.updated",
      status: "info",
      title: `Updated authentication for ${project.name}`,
      message: `Auth type: ${body.type}.`,
      projectId: project.id,
    });
    res.json({ project: await withSecretStatus(updated) });
  }),
);

export function projectSummary(): {
  projects: RelayProject[];
  running: number;
} {
  const list = listProjects().map(decorateProject);
  return { projects: list, running: list.filter((project) => project.status === "running").length };
}

export { listRunningProcesses };
