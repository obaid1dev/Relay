import { chromium, type BrowserContext, type Locator, type Page } from "playwright";
import type { BrowserAction, Step } from "./actions.js";

export interface BrowserActionResult {
  text: string;
  imageBase64?: string;
  isError: boolean;
}

function timeoutFor(action: BrowserAction): number {
  const configured = Number(process.env.RELAY_TIMEOUT_MS ?? "0");
  const base = Number.isFinite(configured) && configured > 0 ? configured : action.timeoutMs ?? 45000;
  return Math.min(Math.max(base, 5000), 180000);
}

function profilePath(): string {
  const value = process.env.RELAY_BROWSER_PROFILE?.trim();
  if (!value) {
    throw new Error(
      "RELAY_BROWSER_PROFILE is not set. Point it at the dedicated browser profile created in Relay's Browser Sessions page, or set it to a local folder to start a new signed-out profile.",
    );
  }
  return value;
}

export function resolveLocator(page: Page, locator: Step["locator"], timeout: number): Locator {
  if (!locator) throw new Error("This step has no element locator.");
  const exact = locator.exact ?? false;
  let target: Locator;
  switch (locator.by) {
    case "role":
      target = page.getByRole((locator.role || "button") as never, { name: locator.value, exact });
      break;
    case "label":
      target = page.getByLabel(locator.value, { exact });
      break;
    case "placeholder":
      target = page.getByPlaceholder(locator.value, { exact });
      break;
    case "text":
      target = page.getByText(locator.value, { exact });
      break;
    case "testid":
      target = page.getByTestId(locator.value);
      break;
    case "css":
      target = page.locator(locator.value);
      break;
    default:
      throw new Error(`Unsupported locator strategy: ${String(locator.by)}`);
  }
  if (typeof locator.nth === "number" && locator.nth >= 0) target = target.nth(locator.nth);
  return target;
}

function stepValue(step: Step, input: Record<string, unknown>): string {
  if (step.useParam && step.paramName) {
    const value = input[step.paramName];
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`Missing value for input "${step.paramName}".`);
    }
    return value;
  }
  return step.value ?? "";
}

async function executeStep(page: Page, step: Step, input: Record<string, unknown>, defaultTimeout: number): Promise<void> {
  const timeout = Math.min(step.timeoutMs ?? defaultTimeout, 120000);
  const value = step.useParam ? stepValue(step, input) : step.value;

  switch (step.type) {
    case "goto": {
      const target = step.useParam ? stepValue(step, input) : step.url ?? step.value;
      if (!target) throw new Error("A navigation step needs a URL.");
      await page.goto(target, { waitUntil: "domcontentloaded", timeout });
      return;
    }
    case "click": {
      const locator = resolveLocator(page, step.locator, timeout);
      await locator.waitFor({ state: "visible", timeout });
      await locator.click({ timeout });
      await page.waitForLoadState("domcontentloaded", { timeout: Math.min(timeout, 10000) }).catch(() => undefined);
      return;
    }
    case "fill": {
      const locator = resolveLocator(page, step.locator, timeout);
      await locator.waitFor({ state: "visible", timeout });
      await locator.fill(value ?? "", { timeout });
      return;
    }
    case "select": {
      const locator = resolveLocator(page, step.locator, timeout);
      await locator.selectOption(value ?? "", { timeout });
      return;
    }
    case "press": {
      const locator = resolveLocator(page, step.locator, timeout);
      await locator.press(value ?? "Enter", { timeout });
      return;
    }
    case "wait": {
      await page.waitForTimeout(Math.min(Number(value ?? 1000), 15000));
      return;
    }
    case "waitForText": {
      await page.getByText(value ?? "", { exact: false }).first().waitFor({ state: "visible", timeout });
      return;
    }
    case "assertText": {
      const locator = step.locator ? resolveLocator(page, step.locator, timeout) : page.locator("body");
      await locator.waitFor({ state: "visible", timeout });
      const text = (await locator.innerText({ timeout })) ?? "";
      if (!text.includes(value ?? "")) {
        throw new Error(`Expected the page to contain "${value ?? ""}" but it did not. The site may have changed.`);
      }
      return;
    }
    default:
      throw new Error(`Unsupported step type: ${String(step.type)}`);
  }
}

function friendlyBrowserError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/distribution ['"]?chrome['"]? (was )?not found|Chromium distribution/i.test(message)) {
    return "Google Chrome is not installed or could not be found. Install Chrome from google.com/chrome, or set RELAY_BROWSER_CHANNEL=chromium and run `npx playwright install chromium`.";
  }
  if (/ProcessSingleton|profile|EBUSY|in use|lock/i.test(message)) {
    return "The browser profile is already open in another browser instance. Close the matching Browser Session in Relay (or its browser window) and try again.";
  }
  if (/Executable doesn't exist|browserType.launch/i.test(message)) {
    return "Chromium is not installed for Playwright. Run `npx playwright install chromium` in the generated project folder, or set RELAY_BROWSER_CHANNEL=chrome.";
  }
  if (/Timeout|timeout/i.test(message)) {
    return "The action timed out waiting for the page. Check that the site is reachable and the locators still match.";
  }
  return message.slice(0, 2000);
}

export async function runBrowserAction(
  action: BrowserAction,
  input: Record<string, unknown>,
): Promise<BrowserActionResult> {
  const timeout = timeoutFor(action);
  const channel = process.env.RELAY_BROWSER_CHANNEL === "chromium" ? undefined : ("chrome" as const);
  const headless = process.env.RELAY_BROWSER_HEADLESS === "true";
  let context: BrowserContext | undefined;

  try {
    context = await chromium.launchPersistentContext(profilePath(), {
      channel,
      headless,
      viewport: { width: 1360, height: 900 },
      args: ["--no-first-run", "--no-default-browser-check", "--disable-features=Translate"],
    });
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(Math.min(timeout, 60000));

    if (action.startUrl) {
      await page.goto(action.startUrl, { waitUntil: "domcontentloaded", timeout });
    }

    for (const step of action.steps) {
      await executeStep(page, step, input, timeout);
    }

    const finalUrl = page.url();
    if (action.resultMode === "screenshot") {
      const buffer = await page.screenshot({ type: "png", fullPage: false, timeout: Math.min(timeout, 20000) });
      return {
        text: `Action completed in the browser.\nURL: ${finalUrl}`,
        imageBase64: buffer.toString("base64"),
        isError: false,
      };
    }
    if (action.resultMode === "url") {
      return { text: `Action completed.\nURL: ${finalUrl}`, isError: false };
    }

    let text = "";
    try {
      text = (await page.locator("body").innerText({ timeout: 8000 })).trim();
    } catch {
      text = "(The page did not expose readable text.)";
    }
    const clipped = text.length > 20000 ? `${text.slice(0, 20000)}\n\n[Page text truncated by Relay.]` : text;
    return {
      text: `Action completed in the browser.\nURL: ${finalUrl}\n\n${clipped || "(No visible text on the page.)"}`,
      isError: false,
    };
  } catch (error) {
    return {
      text: `Action failed: ${friendlyBrowserError(error)}\nURL: ${context?.pages()[0]?.url() ?? action.startUrl}`,
      isError: true,
    };
  } finally {
    await context?.close().catch(() => undefined);
  }
}
