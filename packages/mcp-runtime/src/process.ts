import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";

export interface RuntimeLog {
  stream: "stdout" | "stderr" | "system";
  message: string;
}

export interface RunningProcessInfo {
  projectId: string;
  pid?: number;
  startedAt: string;
}

export interface StartOptions {
  projectId: string;
  cwd: string;
  entryPath: string;
  env: Record<string, string>;
  onLog: (log: RuntimeLog) => void;
  onExit?: (code: number | null, expected: boolean) => void;
}

interface ManagedProcess {
  projectId: string;
  child: ChildProcessWithoutNullStreams;
  startedAt: string;
  stopping: boolean;
}

const processes = new Map<string, ManagedProcess>();
const expectedStops = new WeakSet<ChildProcessWithoutNullStreams>();

function cleanEnv(env: Record<string, string>): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = { ...process.env };
  for (const [key, value] of Object.entries(env)) base[key] = value;
  // Keep the MCP protocol stream clean.
  base.FORCE_COLOR = "0";
  base.NO_COLOR = "1";
  return base;
}

export async function assertEntryExists(entryPath: string): Promise<void> {
  try {
    await access(entryPath);
  } catch {
    throw new RelayRuntimeError(
      `The compiled server entry is missing at ${entryPath}. Install dependencies and build the project before starting it.`,
      "missing_entry",
    );
  }
}

export class RelayRuntimeError extends Error {
  code: string;
  constructor(message: string, code = "runtime_error") {
    super(message);
    this.name = "RelayRuntimeError";
    this.code = code;
  }
}

export function isProjectRunning(projectId: string): boolean {
  const managed = processes.get(projectId);
  return Boolean(managed && managed.child.exitCode === null && !managed.child.killed);
}

export function getRunningProcess(projectId: string): RunningProcessInfo | undefined {
  const managed = processes.get(projectId);
  if (!managed || managed.child.exitCode !== null) return undefined;
  return { projectId, pid: managed.child.pid, startedAt: managed.startedAt };
}

export function listRunningProcesses(): RunningProcessInfo[] {
  return [...processes.values()]
    .filter((managed) => managed.child.exitCode === null)
    .map((managed) => ({ projectId: managed.projectId, pid: managed.child.pid, startedAt: managed.startedAt }));
}

export async function startServer(options: StartOptions): Promise<RunningProcessInfo> {
  if (isProjectRunning(options.projectId)) {
    const existing = getRunningProcess(options.projectId);
    if (existing) return existing;
  }
  await assertEntryExists(options.entryPath);

  const child = spawn(process.execPath, [options.entryPath], {
    cwd: options.cwd,
    env: cleanEnv(options.env),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  }) as ChildProcessWithoutNullStreams;

  const managed: ManagedProcess = {
    projectId: options.projectId,
    child,
    startedAt: new Date().toISOString(),
    stopping: false,
  };
  processes.set(options.projectId, managed);

  const attach = (stream: "stdout" | "stderr") => {
    const source = stream === "stdout" ? child.stdout : child.stderr;
    const lines = readline.createInterface({ input: source, crlfDelay: Infinity });
    lines.on("line", (line) => {
      if (line.trim()) options.onLog({ stream, message: line.slice(0, 4000) });
    });
  };
  attach("stdout");
  attach("stderr");

  child.on("error", (error) => {
    options.onLog({ stream: "system", message: `Failed to start the server process: ${error.message}` });
  });

  child.on("close", (code) => {
    const expected = managed.stopping || expectedStops.has(child);
    processes.delete(options.projectId);
    options.onLog({
      stream: "system",
      message: expected
        ? "Server process stopped."
        : `Server process exited unexpectedly with code ${code ?? "unknown"}.`,
    });
    options.onExit?.(code, expected);
  });

  options.onLog({
    stream: "system",
    message: `Started server process${child.pid ? ` (PID ${child.pid})` : ""}.`,
  });

  return { projectId: options.projectId, pid: child.pid, startedAt: managed.startedAt };
}

async function killProcessTree(pid: number): Promise<void> {
  if (process.platform === "win32") {
    await new Promise<void>((resolve) => {
      const killer = spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
      const timer = setTimeout(() => {
        killer.kill();
        resolve();
      }, 5000);
      killer.on("close", () => {
        clearTimeout(timer);
        resolve();
      });
      killer.on("error", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

export async function stopServer(projectId: string): Promise<boolean> {
  const managed = processes.get(projectId);
  if (!managed) return false;
  if (managed.child.exitCode !== null) {
    processes.delete(projectId);
    return false;
  }
  managed.stopping = true;
  expectedStops.add(managed.child);
  const pid = managed.child.pid;

  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 6000);
    managed.child.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    managed.child.kill();
  });

  if (managed.child.exitCode === null && pid) {
    await killProcessTree(pid);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      managed.child.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  processes.delete(projectId);
  return true;
}

export async function stopAllServers(): Promise<void> {
  await Promise.all([...processes.keys()].map((projectId) => stopServer(projectId)));
}

export interface NpmCommandResult {
  code: number;
  output: string;
}

export interface NpmOptions {
  cwd: string;
  args: string[];
  onLine?: (line: string) => void;
  timeoutMs?: number;
}

export async function runNpm(options: NpmOptions): Promise<NpmCommandResult> {
  await mkdir(options.cwd, { recursive: true });
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const lines: string[] = [];

  return new Promise<NpmCommandResult>((resolve, reject) => {
    const child = spawn(npmCommand, options.args, {
      cwd: options.cwd,
      env: {
        ...process.env,
        npm_config_fund: "false",
        npm_config_audit: "false",
        npm_config_update_notifier: "false",
        NO_COLOR: "1",
      },
      windowsHide: true,
      shell: process.platform === "win32",
    });

    const capture = (stream: "stdout" | "stderr") => {
      const reader = readline.createInterface({
        input: stream === "stdout" ? child.stdout : child.stderr,
        crlfDelay: Infinity,
      });
      reader.on("line", (line) => {
        if (!line.trim()) return;
        lines.push(line);
        if (lines.length > 400) lines.shift();
        options.onLine?.(line);
      });
    };
    if (child.stdout) capture("stdout");
    if (child.stderr) capture("stderr");

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`npm ${options.args.join(" ")} timed out after ${Math.round((options.timeoutMs ?? 300000) / 1000)}s.`));
    }, options.timeoutMs ?? 300000);

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Could not run npm: ${error.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output: lines.join("\n") });
    });
  });
}

export async function installDependencies(
  projectPath: string,
  onLine?: (line: string) => void,
): Promise<void> {
  const result = await runNpm({
    cwd: projectPath,
    args: ["install", "--no-audit", "--no-fund", "--loglevel=error"],
    onLine,
    timeoutMs: 900000,
  });
  if (result.code !== 0) {
    throw new RelayRuntimeError(
      "Dependency installation failed. Check your internet connection and the generated package.json.",
      "install_failed",
    );
  }
}

export async function buildProject(projectPath: string, onLine?: (line: string) => void): Promise<void> {
  const result = await runNpm({
    cwd: projectPath,
    args: ["run", "build"],
    onLine,
    timeoutMs: 600000,
  });
  if (result.code !== 0) {
    throw new RelayRuntimeError(
      "The TypeScript build failed. Run `npm run build` in the project folder to see the full compiler output.",
      "build_failed",
    );
  }
}

export async function hasInstalledDependencies(projectPath: string): Promise<boolean> {
  try {
    await access(path.join(projectPath, "node_modules", "@modelcontextprotocol", "sdk", "package.json"));
    return true;
  } catch {
    return false;
  }
}

export async function hasBuiltEntry(entryPath: string): Promise<boolean> {
  try {
    await access(entryPath);
    return true;
  } catch {
    return false;
  }
}
