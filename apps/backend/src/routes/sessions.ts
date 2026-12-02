import { randomUUID } from "node:crypto";
import { chmod, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import { z } from "zod";
import {
  closeBrowserSession,
  getOpenSessionUrl,
  getRecording,
  isSessionOpen,
  navigateSession,
  openBrowserSession,
  startRecording,
  stopRecording,
  clearRecording,
  type SessionDescriptor,
} from "@relay/website-analyzer";
import { paths, inside } from "../config.js";
import {
  addActivity,
  deleteSessionRow,
  getSession,
  insertSession,
  listSessions,
  updateSession,
} from "../db.js";
import { AppError, asyncHandler } from "../errors.js";

export const sessionsRouter = Router();

function liveSession(session: ReturnType<typeof listSessions>[number]) {
  return {
    ...session,
    status: isSessionOpen(session.id) ? ("open" as const) : ("closed" as const),
    currentUrl: getOpenSessionUrl(session.id) ?? session.currentUrl,
  };
}

function descriptor(session: NonNullable<ReturnType<typeof getSession>>): SessionDescriptor {
  return { id: session.id, name: session.name, profilePath: session.profilePath };
}

sessionsRouter.get(
  "/sessions",
  asyncHandler(async (_req, res) => {
    res.json({ sessions: listSessions().map(liveSession) });
  }),
);

sessionsRouter.post(
  "/sessions",
  asyncHandler(async (req, res) => {
    const body = z.object({ name: z.string().trim().min(2).max(60) }).parse(req.body);
    const id = randomUUID();
    const profilePath = path.join(paths.profiles, id);
    await mkdir(profilePath, { recursive: true, mode: 0o700 });
    await chmod(profilePath, 0o700).catch(() => undefined);
    const now = new Date().toISOString();
    const session = insertSession({
      id,
      name: body.name,
      profilePath,
      createdAt: now,
      updatedAt: now,
      status: "closed",
      assignedProjectCount: 0,
    });
    addActivity({
      type: "browser.session",
      status: "info",
      title: `Created browser session “${body.name}”`,
      message: "A Chromium profile folder was created. No account is connected until you sign in.",
      meta: { sessionId: id },
    });
    res.status(201).json({ session: liveSession(session) });
  }),
);

sessionsRouter.patch(
  "/sessions/:id",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    const body = z.object({ name: z.string().trim().min(2).max(60) }).parse(req.body);
    updateSession(session.id, { name: body.name });
    res.json({ session: liveSession(getSession(session.id)!) });
  }),
);

sessionsRouter.post(
  "/sessions/:id/open",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    const result = await openBrowserSession(descriptor(session));
    addActivity({
      type: "browser.session",
      status: "success",
      title: `Opened browser session “${session.name}”`,
      message: "Sign in inside the Chromium window. Relay does not read or export credentials.",
      meta: { sessionId: session.id },
    });
    res.json({ status: "open", currentUrl: result.currentUrl, session: liveSession(getSession(session.id)!) });
  }),
);

sessionsRouter.post(
  "/sessions/:id/close",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    const closed = await closeBrowserSession(session.id);
    updateSession(session.id, {
      currentUrl: getOpenSessionUrl(session.id) ?? session.currentUrl ?? null,
    });
    if (closed) {
      addActivity({
        type: "browser.session",
        status: "info",
        title: `Closed browser session “${session.name}”`,
        meta: { sessionId: session.id },
      });
    }
    res.json({ status: "closed", closed });
  }),
);

sessionsRouter.post(
  "/sessions/:id/navigate",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    const body = z.object({ url: z.string().min(1).max(2000) }).parse(req.body);
    const result = await navigateSession(descriptor(session), body.url);
    updateSession(session.id, { currentUrl: result.url });
    addActivity({
      type: "browser.session",
      status: "success",
      title: `Opened ${result.title || result.url}`,
      message: `Session “${session.name}”`,
      meta: { sessionId: session.id, url: result.url },
    });
    res.json({ url: result.url, title: result.title, session: liveSession(getSession(session.id)!) });
  }),
);

sessionsRouter.delete(
  "/sessions/:id",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    const force = String(req.query.force ?? "false") === "true";
    const deleteFiles = String(req.query.deleteFiles ?? "true") !== "false";
    if ((session.assignedProjectCount ?? 0) > 0 && !force) {
      throw new AppError(
        `${session.assignedProjectCount} generated server(s) use this session. Deleting it will break their automation. Confirm to continue.`,
        409,
        "session_in_use",
      );
    }
    await closeBrowserSession(session.id);
    if (deleteFiles) {
      if (!inside(paths.profiles, session.profilePath)) {
        throw new AppError("Relay refused to delete a profile outside its managed folder.", 409, "unsafe_delete");
      }
      await rm(session.profilePath, { recursive: true, force: true });
    }
    deleteSessionRow(session.id);
    addActivity({
      type: "security.action",
      status: "warning",
      title: `Deleted browser session “${session.name}”`,
      message: deleteFiles
        ? "The Chromium profile and its signed-in state were removed."
        : "The session record was removed; the profile folder was kept.",
      meta: { sessionId: session.id },
    });
    res.json({ ok: true });
  }),
);

sessionsRouter.post(
  "/sessions/:id/record/start",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    startRecording(session.id);
    addActivity({
      type: "browser.session",
      status: "info",
      title: `Recording interactions in “${session.name}”`,
      message: "Clicks and field focus are recorded. Typed values and passwords are never captured.",
      meta: { sessionId: session.id },
    });
    res.json({ recording: true });
  }),
);

sessionsRouter.post(
  "/sessions/:id/record/stop",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    stopRecording(session.id);
    res.json(getRecording(session.id));
  }),
);

sessionsRouter.get(
  "/sessions/:id/record",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    res.json(getRecording(session.id));
  }),
);

sessionsRouter.delete(
  "/sessions/:id/record",
  asyncHandler(async (req, res) => {
    const session = getSession(String(req.params.id));
    if (!session) throw new AppError("That browser session does not exist.", 404, "session_not_found");
    clearRecording(session.id);
    res.json({ ok: true });
  }),
);

export { liveSession };
