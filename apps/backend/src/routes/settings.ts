import { mkdir, rm, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { Router } from "express";
import { z } from "zod";
import type { AppSettings } from "@relay/shared";
import { closeAllBrowserSessions } from "@relay/website-analyzer";
import { stopAllServers } from "@relay/mcp-runtime";
import { inside, paths } from "../config.js";
import {
  addActivity,
  clearActivity,
  clearServerLogs,
  deleteAllSessionRows,
  deleteProjectRow,
  getSettings,
  listProjects,
  resetSettings,
  updateSettings,
} from "../db.js";
import { AppError, asyncHandler } from "../errors.js";
import { resetDemoData } from "../demo.js";

export const settingsRouter = Router();

settingsRouter.get(
  "/settings",
  asyncHandler(async (_req, res) => {
    res.json({ settings: getSettings() });
  }),
);

settingsRouter.patch(
  "/settings",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        theme: z.enum(["dark", "light", "system"]).optional(),
        projectDirectory: z.string().min(2).max(500).optional(),
        defaultTimeoutMs: z.number().int().min(1000).max(300000).optional(),
        installOnGenerate: z.boolean().optional(),
        launchBrowserVisible: z.boolean().optional(),
        browserChannel: z.enum(["chrome", "chromium"]).optional(),
        autoStartOnLaunch: z.boolean().optional(),
        allowPrivateNetworkSpecs: z.boolean().optional(),
        onboardingComplete: z.boolean().optional(),
      })
      .parse(req.body);

    if (body.projectDirectory) {
      if (!path.isAbsolute(body.projectDirectory)) {
        throw new AppError("The project directory must be an absolute path.", 422, "invalid_path");
      }
      try {
        await mkdir(body.projectDirectory, { recursive: true });
        await access(body.projectDirectory, constants.W_OK);
      } catch {
        throw new AppError(
          `Relay cannot write to ${body.projectDirectory}. Choose another folder.`,
          422,
          "path_unwritable",
        );
      }
    }

    const before = getSettings();
    const settings = updateSettings(body as Partial<AppSettings>);
    const changed = Object.keys(body).filter(
      (key) =>
        (body as Record<string, unknown>)[key] !==
        ((before as unknown) as Record<string, unknown>)[key],
    );
    if (changed.length) {
      addActivity({
        type: "settings.updated",
        status: "info",
        title: "Updated settings",
        message: changed.join(", "),
      });
    }
    res.json({ settings });
  }),
);

settingsRouter.post(
  "/settings/clear-sessions",
  asyncHandler(async (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    await closeAllBrowserSessions();
    await rm(paths.profiles, { recursive: true, force: true });
    await mkdir(paths.profiles, { recursive: true });
    deleteAllSessionRows();
    addActivity({
      type: "security.action",
      status: "warning",
      title: "Cleared all browser sessions",
      message: "All Chromium profiles and their local signed-in state were deleted.",
    });
    res.json({ ok: true });
  }),
);

settingsRouter.post(
  "/settings/clear-projects",
  asyncHandler(async (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    await stopAllServers();
    const projects = listProjects();
    for (const project of projects) {
      if (inside(paths.home, project.projectPath) || inside(getSettings().projectDirectory, project.projectPath)) {
        await rm(project.projectPath, { recursive: true, force: true });
      }
      deleteProjectRow(project.id);
    }
    addActivity({
      type: "security.action",
      status: "warning",
      title: "Cleared all generated MCP servers",
      message: `${projects.length} project(s) and their files were removed.`,
    });
    res.json({ ok: true, removed: projects.length });
  }),
);

settingsRouter.post(
  "/settings/reset",
  asyncHandler(async (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    await stopAllServers();
    await closeAllBrowserSessions();
    for (const project of listProjects()) {
      if (inside(paths.home, project.projectPath) || inside(getSettings().projectDirectory, project.projectPath)) {
        await rm(project.projectPath, { recursive: true, force: true });
      }
      deleteProjectRow(project.id);
    }
    await rm(paths.profiles, { recursive: true, force: true });
    await mkdir(paths.profiles, { recursive: true });
    deleteAllSessionRows();
    clearActivity();
    clearServerLogs();
    resetSettings();
    resetDemoData();
    addActivity({
      type: "security.action",
      status: "warning",
      title: "Reset application data",
      message: "Projects, browser sessions, activity, logs and preferences were reset.",
    });
    res.json({ ok: true });
  }),
);

export const healthRouter = Router();

healthRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    res.json({
      ok: true,
      version: "0.1.0",
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      relayHome: paths.home,
    });
  }),
);
