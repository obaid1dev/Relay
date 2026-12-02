import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  browserLaunchOptions,
  chromeExecutableCandidates,
  isPersonalChromeProfile,
} from "@relay/website-analyzer";

describe("Chrome detection", () => {
  it("looks in the standard Windows install locations", () => {
    const candidates = chromeExecutableCandidates("win32", {
      ProgramFiles: "C:\\Program Files",
      "ProgramFiles(x86)": "C:\\Program Files (x86)",
      LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
    } as NodeJS.ProcessEnv);

    expect(candidates).toContain(
      path.join("C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    );
    expect(candidates).toContain(
      path.join("C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    );
    expect(candidates).toContain(
      path.join("C:\\Users\\me\\AppData\\Local", "Google", "Chrome", "Application", "chrome.exe"),
    );
  });

  it("looks in the standard macOS and Linux locations", () => {
    expect(chromeExecutableCandidates("darwin", {}, "/Users/me")).toContain(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    );
    expect(chromeExecutableCandidates("linux", {}, "/home/me")).toContain("/usr/bin/google-chrome");
  });
});

describe("dedicated profile guard", () => {
  const env = { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" } as NodeJS.ProcessEnv;

  it("rejects the personal Windows Chrome profile and its children", () => {
    expect(
      isPersonalChromeProfile("C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\User Data", "win32", env),
    ).toBe(true);
    expect(
      isPersonalChromeProfile("C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\User Data\\Default", "win32", env),
    ).toBe(true);
  });

  it("allows a dedicated Relay profile", () => {
    expect(isPersonalChromeProfile("C:\\Users\\me\\.relay\\profiles\\session-1", "win32", env)).toBe(false);
  });

  it("rejects the personal macOS Chrome profile", () => {
    expect(
      isPersonalChromeProfile(
        "/Users/me/Library/Application Support/Google/Chrome/Default",
        "darwin",
        {},
        "/Users/me",
      ),
    ).toBe(true);
  });
});

describe("browser launch options", () => {
  it("uses the installed Chrome channel with a visible window and no stealth flags", () => {
    const options = browserLaunchOptions("chrome", false);

    expect(options.channel).toBe("chrome");
    expect(options.headless).toBe(false);
    expect(options.args.join(" ")).not.toMatch(/webdriver|automation|stealth|fingerprint/i);
  });

  it("uses Playwright Chromium when the fallback channel is selected", () => {
    const options = browserLaunchOptions("chromium", true);

    expect(options.channel).toBeUndefined();
    expect(options.headless).toBe(true);
  });
});
