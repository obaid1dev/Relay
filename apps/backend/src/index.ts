import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { closeAllBrowserSessions } from "@relay/website-analyzer";
import { listRunningProcesses, startServer, stopAllServers } from "@relay/mcp-runtime";
import { APP_VERSION, PORT, WEB_DEV_PORT, ensureAppDirectories, paths } from "./config.js";
import { addServerLog, getDb, getSettings, listProjects, updateProject } from "./db.js";
import { demoRouter } from "./demo.js";
import { errorMiddleware } from "./errors.js";
import { analyzeRouter } from "./routes/analyze.js";
import { projectsRouter } from "./routes/projects.js";
import { sessionsRouter } from "./routes/sessions.js";
import { settingsRouter, healthRouter } from "./routes/settings.js";
import { activityRouter, systemRouter } from "./routes/system.js";
import { buildRuntimeEnv } from "./runtime.js";

const webDist = fileURLToPath(new URL("../../desktop-web/dist", import.meta.url));
const webIndex = path.join(webDist, "index.html");

async function autoStartProjects(): Promise<void> {
  const settings = getSettings();
  if (!settings.autoStartOnLaunch) return;
  for (const project of listProjects()) {
    if (!existsSync(project.entryPath)) continue;
    try {
      const { env } = await buildRuntimeEnv(project, settings);
      await startServer({
        projectId: project.id,
        cwd: project.projectPath,
        entryPath: project.entryPath,
        env,
        onLog: (log) => addServerLog(project.id, log.stream, log.message.slice(0, 4000)),
        onExit: (code, expected) => {
          updateProject(project.id, { status: expected ? "ready" : "error" });
          if (!expected) {
            addServerLog(project.id, "system", `Process exited unexpectedly with code ${code ?? "unknown"}.`);
          }
        },
      });
      updateProject(project.id, { status: "running" });
    } catch (error) {
      addServerLog(
        project.id,
        "system",
        `Auto-start failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }
  }
}

async function main(): Promise<void> {
  await ensureAppDirectories();
  getDb();

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "15mb" }));

  app.use((req, _res, next) => {
    if (req.path.startsWith("/api") && !req.path.startsWith("/api/demo-api")) {
      // Never log bodies — they can contain credentials and tool inputs.
      console.log(`[relay] ${req.method} ${req.path}`);
    }
    next();
  });

  app.use("/api/demo-api", demoRouter);
  app.use("/api", projectsRouter);
  app.use("/api", analyzeRouter);
  app.use("/api", sessionsRouter);
  app.use("/api", settingsRouter);
  app.use("/api", healthRouter);
  app.use("/api", systemRouter);
  app.use("/api", activityRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "That API endpoint does not exist." } });
  });

  if (existsSync(webIndex)) {
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(webIndex);
    });
  } else {
    app.get("/", (_req, res) => {
      res
        .status(200)
        .type("text/plain")
        .send(
          [
            "Relay API is running.",
            "",
            "The web interface has not been built yet.",
            `Run the Vite dev server at http://localhost:${WEB_DEV_PORT} or run: npm run build`,
            "",
          ].join("\n"),
        );
    });
  }

  app.use(errorMiddleware);

  const server = app.listen(PORT, "127.0.0.1", () => {
    console.log("");
    console.log(`  Relay ${APP_VERSION} — Anything into MCP.`);
    console.log(`  API:      http://localhost:${PORT}/api/health`);
    console.log(`  Web UI:   ${existsSync(webIndex) ? `http://localhost:${PORT}` : `http://localhost:${WEB_DEV_PORT} (dev)`}`);
    console.log(`  Data:     ${paths.home}`);
    console.log(`  Running:  ${listRunningProcesses().length} managed server(s)`);
    console.log("");
    void autoStartProjects();
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(
        `\nRelay cannot start: port ${PORT} is already in use.\n` +
          `Stop the other process, or set RELAY_PORT to a free port and try again.\n`,
      );
    } else {
      console.error("Relay failed to start the local API server:", error.message);
    }
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[relay] ${signal} received. Cleaning up...`);
    try {
      await Promise.allSettled([stopAllServers(), closeAllBrowserSessions()]);
    } finally {
      server.close();
      process.exit(0);
    }
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("Relay failed to start:", error instanceof Error ? error.message : error);
  process.exit(1);
});
