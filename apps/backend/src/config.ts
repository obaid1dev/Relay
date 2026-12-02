import os from "node:os";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export const APP_VERSION = "0.1.0";

export function relayHome(): string {
  return path.resolve(process.env.RELAY_HOME?.trim() || path.join(os.homedir(), ".relay"));
}

export const paths = {
  get home(): string {
    return relayHome();
  },
  get database(): string {
    return path.join(relayHome(), "relay.db");
  },
  get projects(): string {
    return path.join(relayHome(), "projects");
  },
  get profiles(): string {
    return path.join(relayHome(), "profiles");
  },
  get secretsKey(): string {
    return path.join(relayHome(), "secret.key");
  },
  get logs(): string {
    return path.join(relayHome(), "logs");
  },
};

export const PORT = Number(process.env.RELAY_PORT ?? 4318);
export const WEB_DEV_PORT = Number(process.env.RELAY_WEB_PORT ?? 4317);

export async function ensureAppDirectories(): Promise<void> {
  await Promise.all([
    mkdir(paths.home, { recursive: true }),
    mkdir(paths.projects, { recursive: true }),
    mkdir(paths.profiles, { recursive: true }),
    mkdir(paths.logs, { recursive: true }),
  ]);
}

export function inside(parent: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}
