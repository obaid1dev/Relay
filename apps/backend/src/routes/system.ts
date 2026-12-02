import { Router } from "express";
import { z } from "zod";
import { detectClients, listRunningProcesses, revealInFileManager } from "@relay/mcp-runtime";
import { getJob } from "../jobs.js";
import { addActivity, getSettings, listActivity, listProjects, listSessions, getStats } from "../db.js";
import { AppError, asyncHandler } from "../errors.js";
import { isSessionOpen, getOpenSessionUrl } from "@relay/website-analyzer";
import { paths, APP_VERSION } from "../config.js";
import { sampleOpenApiSpec } from "../sample.js";
import { decorateProject } from "./projects.js";

export const activityRouter = Router();

activityRouter.get(
  "/activity",
  asyncHandler(async (req, res) => {
    const query = z
      .object({
        search: z.string().max(200).optional(),
        type: z.string().max(80).optional(),
        status: z.enum(["info", "success", "warning", "error"]).optional(),
        projectId: z.string().max(100).optional(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
        offset: z.coerce.number().int().min(0).optional(),
      })
      .parse(req.query);
    res.json(listActivity(query));
  }),
);

export const systemRouter = Router();

systemRouter.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const projects = listProjects();
    const running = projects.filter((project) =>
      listRunningProcesses().some((processInfo) => processInfo.projectId === project.id),
    ).length;
    const base = getStats();
    res.json({
      stats: {
        totalProjects: base.totalProjects,
        runningProjects: running,
        totalTools: base.totalTools,
        toolCalls: base.toolCalls,
        successfulCalls: base.successfulCalls,
        recentActivity: listActivity({ limit: 6 }).events,
      },
    });
  }),
);

systemRouter.get(
  "/bootstrap",
  asyncHandler(async (_req, res) => {
    const projects = listProjects().map(decorateProject);
    const running = projects.filter((project) => project.status === "running").length;
    const base = getStats();
    const sessions = listSessions().map((session) => ({
      ...session,
      status: isSessionOpen(session.id) ? ("open" as const) : ("closed" as const),
      currentUrl: getOpenSessionUrl(session.id) ?? session.currentUrl,
    }));
    res.json({
      settings: getSettings(),
      stats: {
        totalProjects: base.totalProjects,
        runningProjects: running,
        totalTools: base.totalTools,
        enabledTools: base.enabledTools,
        toolCalls: base.toolCalls,
        successfulCalls: base.successfulCalls,
        recentActivity: listActivity({ limit: 6 }).events,
      },
      projects: projects.slice(0, 6),
      sessions,
      system: {
        version: APP_VERSION,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        relayHome: paths.home,
        database: paths.database,
        projectsDirectory: getSettings().projectDirectory,
        profilesDirectory: paths.profiles,
      },
    });
  }),
);

systemRouter.get(
  "/jobs/:id",
  asyncHandler(async (req, res) => {
    const job = getJob(String(req.params.id));
    if (!job) {
      throw new AppError(
        "This operation is no longer available. It may have finished long ago or the backend restarted.",
        404,
        "job_not_found",
      );
    }
    res.json({ job });
  }),
);

systemRouter.get(
  "/clients",
  asyncHandler(async (_req, res) => {
    res.json({ clients: await detectClients() });
  }),
);

systemRouter.get(
  "/sample/openapi",
  asyncHandler(async (_req, res) => {
    res.json({ spec: sampleOpenApiSpec(), name: "Relay Demo API" });
  }),
);

systemRouter.get(
  "/system/info",
  asyncHandler(async (_req, res) => {
    res.json({
      version: APP_VERSION,
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      relayHome: paths.home,
      database: paths.database,
      projectsDirectory: getSettings().projectDirectory,
      profilesDirectory: paths.profiles,
    });
  }),
);

systemRouter.post(
  "/system/open-data-folder",
  asyncHandler(async (_req, res) => {
    revealInFileManager(paths.home);
    res.json({ ok: true });
  }),
);

systemRouter.post(
  "/system/clear-activity",
  asyncHandler(async (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    const { clearActivity } = await import("../db.js");
    clearActivity();
    addActivity({
      type: "security.action",
      status: "info",
      title: "Cleared activity log",
    });
    res.json({ ok: true });
  }),
);
