import { spawn } from "node:child_process";
import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ClientDetection } from "@relay/shared";

export function claudeDesktopConfigPath(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Claude", "claude_desktop_config.json");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  }
  return path.join(os.homedir(), ".config", "Claude", "claude_desktop_config.json");
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function commandExists(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(process.platform === "win32" ? "where" : "which", [command], {
      stdio: "ignore",
      windowsHide: true,
      shell: process.platform === "win32",
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve(false);
    }, 3000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

export async function detectClients(): Promise<ClientDetection[]> {
  const desktopPath = claudeDesktopConfigPath();
  const desktopDetected = await exists(desktopPath);
  const codeDetected = await commandExists("claude");

  return [
    {
      id: "claude-desktop",
      name: "Claude Desktop",
      detected: desktopDetected,
      detail: desktopDetected
        ? "Configuration file found."
        : "Configuration file not found. Install Claude Desktop to add servers automatically.",
      configPath: desktopPath,
    },
    {
      id: "claude-code",
      name: "Claude Code",
      detected: codeDetected,
      detail: codeDetected
        ? "The `claude` command is available in your PATH."
        : "The `claude` command was not found. You can still copy the config snippet.",
    },
    {
      id: "generic",
      name: "Any stdio MCP client",
      detected: true,
      detail: "Use the JSON snippet on the project's Connect tab.",
    },
  ];
}

export interface ClaudeDesktopAddInput {
  slug: string;
  entryPath: string;
  env?: Record<string, string>;
}

export async function addToClaudeDesktop(input: ClaudeDesktopAddInput): Promise<{ configPath: string; backupPath: string }> {
  const configPath = claudeDesktopConfigPath();
  await mkdir(path.dirname(configPath), { recursive: true });

  let existing: Record<string, unknown> = {};
  let hadFile = false;
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      existing = parsed as Record<string, unknown>;
    }
    hadFile = true;
  } catch {
    existing = {};
  }

  const backupPath = `${configPath}.relay-backup-${Date.now()}`;
  if (hadFile) await copyFile(configPath, backupPath);

  const servers =
    existing.mcpServers && typeof existing.mcpServers === "object" && !Array.isArray(existing.mcpServers)
      ? ({ ...(existing.mcpServers as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  const entry: Record<string, unknown> = {
    command: "node",
    args: [input.entryPath],
  };
  if (input.env && Object.keys(input.env).length) entry.env = input.env;
  servers[input.slug] = entry;
  existing.mcpServers = servers;

  await writeFile(configPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
  return { configPath, backupPath };
}

export function revealInFileManager(target: string): void {
  if (process.platform === "win32") {
    spawn("explorer.exe", [target], { detached: true, stdio: "ignore", windowsHide: false }).unref();
    return;
  }
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  spawn(command, [target], { detached: true, stdio: "ignore" }).unref();
}

export function openExternal(url: string): void {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    return;
  }
  spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}
