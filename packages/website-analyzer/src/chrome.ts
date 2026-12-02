import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";
import type { BrowserAvailability, BrowserChannel } from "@relay/shared";

const execFileAsync = promisify(execFile);

/**
 * Known locations for a normal Google Chrome installation. Relay uses the
 * installed browser through Playwright's `channel: "chrome"` so the browser
 * identifies itself as Chrome rather than Playwright's bundled Chromium build.
 */
export function chromeExecutableCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home = os.homedir(),
): string[] {
  if (platform === "win32") {
    const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(
      (value): value is string => Boolean(value),
    );
    return [
      ...new Set(roots.map((root) => path.join(root, "Google", "Chrome", "Application", "chrome.exe"))),
    ];
  }
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      path.join(home, "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ];
  }
  return [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
}

/**
 * True when the path is (or is inside) a personal Chrome profile. Relay must
 * never open, modify, or copy from the user's own browser profile.
 */
export function isPersonalChromeProfile(
  profilePath: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home = os.homedir(),
): boolean {
  const resolved = path.resolve(profilePath);
  const personal: string[] = [];
  if (platform === "win32" && env.LOCALAPPDATA) {
    personal.push(path.join(env.LOCALAPPDATA, "Google", "Chrome", "User Data"));
  } else if (platform === "darwin") {
    personal.push(path.join(home, "Library", "Application Support", "Google", "Chrome"));
  } else {
    personal.push(
      path.join(home, ".config", "google-chrome"),
      path.join(home, ".config", "chromium"),
    );
  }
  return personal.some((dir) => {
    const base = path.resolve(dir);
    return resolved === base || resolved.startsWith(`${base}${path.sep}`);
  });
}

let chromeCache: { at: number; value: BrowserAvailability } | undefined;

async function readChromeVersion(executablePath: string): Promise<string | undefined> {
  if (process.platform === "win32") {
    for (const hive of ["HKLM", "HKCU"]) {
      try {
        const { stdout } = await execFileAsync(
          "reg",
          ["query", `${hive}\\SOFTWARE\\Google\\Chrome\\BLBeacon`, "/v", "version"],
          { timeout: 2000, windowsHide: true },
        );
        const match = stdout.match(/version\s+REG_SZ\s+([0-9.]+)/i);
        if (match) return match[1];
      } catch {
        // The key is missing for this hive; try the next one.
      }
    }
  }

  try {
    const directory = path.dirname(executablePath);
    const versions = readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d+\.\d+\.\d+\.\d+$/.test(entry.name))
      .map((entry) => entry.name)
      .sort((left, right) => {
        const a = left.split(".").map(Number);
        const b = right.split(".").map(Number);
        for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
          const diff = (a[index] ?? 0) - (b[index] ?? 0);
          if (diff !== 0) return diff;
        }
        return 0;
      });
    return versions.at(-1);
  } catch {
    return undefined;
  }
}

export async function detectChrome(force = false): Promise<BrowserAvailability> {
  if (!force && chromeCache && Date.now() - chromeCache.at < 60_000) return chromeCache.value;

  const executablePath = chromeExecutableCandidates().find((candidate) => existsSync(candidate));
  let value: BrowserAvailability;
  if (!executablePath) {
    value = {
      installed: false,
      detail: "Google Chrome was not found in the usual install locations.",
    };
  } else {
    const version = await readChromeVersion(executablePath);
    value = {
      installed: true,
      executablePath,
      version,
      detail: version ? `Google Chrome ${version} is installed.` : "Google Chrome is installed.",
    };
  }
  chromeCache = { at: Date.now(), value };
  return value;
}

export function detectChromium(): BrowserAvailability {
  try {
    const executablePath = chromium.executablePath();
    const installed = Boolean(executablePath) && existsSync(executablePath);
    return {
      installed,
      executablePath: installed ? executablePath : undefined,
      detail: installed
        ? "Playwright Chromium is installed."
        : "Playwright Chromium is not installed. Run `npx playwright install chromium`.",
    };
  } catch {
    return {
      installed: false,
      detail: "Playwright Chromium is not installed. Run `npx playwright install chromium`.",
    };
  }
}

/**
 * Launch options shared by Relay's managed sessions and generated tools.
 * Chrome is used through Playwright's official channel support: no stealth
 * plugins, no fingerprint spoofing, and no disabled browser security.
 */
export function browserLaunchOptions(channel: BrowserChannel, headless: boolean) {
  return {
    channel: channel === "chrome" ? ("chrome" as const) : undefined,
    headless,
    viewport: { width: 1360, height: 900 },
    args: ["--no-first-run", "--no-default-browser-check", "--disable-features=Translate"],
  };
}
