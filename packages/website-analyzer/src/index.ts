import { chromium, type BrowserContext, type Page } from "playwright";
import type {
  BrowserAccountCheck,
  BrowserAvailability,
  BrowserChannel,
  BrowserTab,
  RecordedInteraction,
  WebsiteInspection,
} from "@relay/shared";
import {
  browserLaunchOptions,
  detectChrome,
  detectChromium,
  isPersonalChromeProfile,
} from "./chrome.js";

export * from "./chrome.js";

export interface SessionDescriptor {
  id: string;
  name: string;
  profilePath: string;
}

export interface BrowserLaunchOptions {
  channel?: BrowserChannel;
  headless?: boolean;
}

interface ManagedTab {
  id: string;
  page: Page;
  title: string;
  url: string;
}

interface ManagedSession {
  descriptor: SessionDescriptor;
  context: BrowserContext;
  openedAt: string;
  recording: boolean;
  recorded: RecordedInteraction[];
  channel: BrowserChannel;
  tabs: Map<string, ManagedTab>;
  activeTabId?: string;
}

const sessions = new Map<string, ManagedSession>();
const closing = new Set<string>();
let tabSequence = 0;

export class BrowserSessionError extends Error {
  code: string;
  constructor(message: string, code = "browser_error") {
    super(message);
    this.name = "BrowserSessionError";
    this.code = code;
  }
}

function friendlyLaunchError(error: unknown, channel: BrowserChannel): BrowserSessionError {
  const message = error instanceof Error ? error.message : String(error);
  if (channel === "chrome" && /distribution ['"]?chrome['"]? (was )?not found|Chromium distribution/i.test(message)) {
    return new BrowserSessionError(
      "Google Chrome was not found by Playwright. Install Chrome from google.com/chrome, or switch to Playwright Chromium in Settings.",
      "chrome_missing",
    );
  }
  if (/Executable doesn't exist|browserType.launch/i.test(message)) {
    return new BrowserSessionError(
      "Playwright Chromium is not installed. Run `npx playwright install chromium` in the Relay folder, or switch to Google Chrome in Settings.",
      "chromium_missing",
    );
  }
  if (/ProcessSingleton|SingletonLock|EBUSY|profile.*(use|lock)|in use/i.test(message)) {
    return new BrowserSessionError(
      "That browser profile is already in use by another browser process. Close the other browser window, then reopen this session.",
      "profile_locked",
    );
  }
  const browserName = channel === "chrome" ? "Google Chrome" : "Chromium";
  return new BrowserSessionError(`${browserName} could not be launched: ${message.slice(0, 500)}`, "launch_failed");
}

function assertDedicatedProfile(profilePath: string): void {
  if (isPersonalChromeProfile(profilePath)) {
    throw new BrowserSessionError(
      "Relay will not use your personal Chrome profile. Sessions always use a dedicated profile folder created by Relay.",
      "personal_profile",
    );
  }
}

export function isSessionOpen(id: string): boolean {
  return sessions.has(id);
}

function activeTab(managed?: ManagedSession): ManagedTab | undefined {
  if (!managed) return undefined;
  const selected = managed.activeTabId ? managed.tabs.get(managed.activeTabId) : undefined;
  if (selected && !selected.page.isClosed()) return selected;
  return [...managed.tabs.values()].filter((tab) => !tab.page.isClosed()).at(-1);
}

function registerTab(managed: ManagedSession, page: Page): ManagedTab {
  const existing = [...managed.tabs.values()].find((tab) => tab.page === page);
  if (existing) return existing;

  const tab: ManagedTab = { id: `tab-${++tabSequence}`, page, title: "", url: page.url() };
  managed.tabs.set(tab.id, tab);
  if (!managed.activeTabId) managed.activeTabId = tab.id;

  const refreshTitle = () => {
    if (page.isClosed()) return;
    void page
      .title()
      .then((title) => {
        tab.title = title;
      })
      .catch(() => undefined);
  };

  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    tab.url = frame.url();
    managed.activeTabId = tab.id;
    refreshTitle();
  });
  page.on("domcontentloaded", () => {
    tab.url = page.url();
    refreshTitle();
  });
  page.on("close", () => {
    managed.tabs.delete(tab.id);
    if (managed.activeTabId === tab.id) managed.activeTabId = activeTab(managed)?.id;
  });

  refreshTitle();
  return tab;
}

function tabInfo(managed: ManagedSession, tab: ManagedTab): BrowserTab {
  return {
    id: tab.id,
    title: tab.title || tab.url || "New tab",
    url: tab.url,
    active: managed.activeTabId === tab.id,
  };
}

export function getSessionTabs(id: string): BrowserTab[] {
  const managed = sessions.get(id);
  if (!managed) return [];
  return [...managed.tabs.values()]
    .filter((tab) => !tab.page.isClosed())
    .map((tab) => tabInfo(managed, tab));
}

export function getOpenSessionUrl(id: string): string | undefined {
  return activeTab(sessions.get(id))?.url;
}

export async function openBrowserSession(
  session: SessionDescriptor,
  options: BrowserLaunchOptions = {},
): Promise<{ currentUrl?: string; tabs: BrowserTab[] }> {
  const existing = sessions.get(session.id);
  if (existing) {
    return { currentUrl: getOpenSessionUrl(session.id), tabs: getSessionTabs(session.id) };
  }

  assertDedicatedProfile(session.profilePath);

  const channel = options.channel ?? "chrome";
  const headless = options.headless ?? false;
  if (channel === "chrome") {
    const chrome = await detectChrome();
    if (!chrome.installed) {
      throw new BrowserSessionError(
        "Google Chrome is not installed. Install Chrome from google.com/chrome, or switch to Playwright Chromium in Settings.",
        "chrome_missing",
      );
    }
  }

  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(
      session.profilePath,
      browserLaunchOptions(channel, headless),
    );
  } catch (error) {
    throw friendlyLaunchError(error, channel);
  }

  const managed: ManagedSession = {
    descriptor: session,
    context,
    openedAt: new Date().toISOString(),
    recording: false,
    recorded: [],
    channel,
    tabs: new Map(),
  };
  sessions.set(session.id, managed);

  for (const page of context.pages()) registerTab(managed, page);
  context.on("page", (page) => {
    registerTab(managed, page);
  });

  await installRecorder(context, session.id);

  context.on("close", () => {
    sessions.delete(session.id);
    closing.delete(session.id);
  });

  const page = activeTab(managed)?.page ?? (await context.newPage());
  const tab = registerTab(managed, page);
  managed.activeTabId = tab.id;
  return { currentUrl: page.url(), tabs: getSessionTabs(session.id) };
}

export async function closeBrowserSession(id: string): Promise<boolean> {
  const managed = sessions.get(id);
  if (!managed) return false;
  closing.add(id);
  sessions.delete(id);
  await managed.context.close().catch(() => undefined);
  closing.delete(id);
  return true;
}

export async function closeAllBrowserSessions(): Promise<void> {
  await Promise.all([...sessions.keys()].map((id) => closeBrowserSession(id)));
}

async function ensurePage(
  session: SessionDescriptor,
  options: BrowserLaunchOptions = {},
): Promise<{ page: Page; context: BrowserContext }> {
  let managed = sessions.get(session.id);
  if (!managed) {
    await openBrowserSession(session, options);
    managed = sessions.get(session.id);
  }
  if (!managed) {
    throw new BrowserSessionError("The browser session could not be opened.", "open_failed");
  }
  const page =
    activeTab(managed)?.page ??
    managed.context.pages().find((candidate) => !candidate.isClosed()) ??
    (await managed.context.newPage());
  const tab = registerTab(managed, page);
  managed.activeTabId = tab.id;
  return { page, context: managed.context };
}

function normalizeInputUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BrowserSessionError("Enter a valid http:// or https:// URL.", "invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BrowserSessionError("Only http and https websites can be inspected.", "invalid_url");
  }
  return url.toString();
}

export async function navigateSession(
  session: SessionDescriptor,
  rawUrl: string,
  options: BrowserLaunchOptions = {},
): Promise<{ url: string; title: string }> {
  const target = normalizeInputUrl(rawUrl);
  const { page } = await ensurePage(session, options);
  try {
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => undefined);
    return { url: page.url(), title: await page.title() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/Timeout/i.test(message)) {
      throw new BrowserSessionError(
        "The page did not finish loading within 45 seconds. Check the URL and whether the site requires a login.",
        "navigation_timeout",
      );
    }
    throw new BrowserSessionError(`Could not open that page: ${message.slice(0, 400)}`, "navigation_failed");
  }
}

export async function inspectSession(
  session: SessionDescriptor,
  rawUrl: string,
  options: BrowserLaunchOptions = {},
): Promise<WebsiteInspection> {
  const target = normalizeInputUrl(rawUrl);
  const { page, context } = await ensurePage(session, options);
  let title = "";
  try {
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => undefined);
    title = await page.title();
  } catch (error) {
    throw new BrowserSessionError(
      `Relay could not inspect that page: ${error instanceof Error ? error.message.slice(0, 400) : "unknown error"}`,
      "inspection_failed",
    );
  }

  // tsx/esbuild injects a `__name` helper into named functions. The extracted
  // callback is serialized into the page, so define the helper there too.
  await page.evaluate("globalThis.__name = globalThis.__name || ((target) => target);").catch(() => undefined);
  const extracted = await page.evaluate(extractPageData);
  let screenshotBase64: string | undefined;
  try {
    const buffer = await page.screenshot({ type: "jpeg", quality: 62, fullPage: false, timeout: 12000 });
    screenshotBase64 = buffer.toString("base64");
  } catch {
    screenshotBase64 = undefined;
  }

  const current = page.url();
  return {
    url: current,
    title: title || extracted.title,
    description: extracted.description,
    textExcerpt: extracted.text,
    elements: extracted.elements,
    forms: extracted.forms,
    capturedAt: new Date().toISOString(),
    screenshotBase64,
  };
}

export async function openSessionTab(
  session: SessionDescriptor,
  rawUrl?: string,
  options: BrowserLaunchOptions = {},
): Promise<{ tab: BrowserTab; tabs: BrowserTab[] }> {
  const { context } = await ensurePage(session, options);
  const managed = sessions.get(session.id);
  if (!managed) throw new BrowserSessionError("The browser session could not be opened.", "open_failed");

  const page = await context.newPage();
  const tab = registerTab(managed, page);
  managed.activeTabId = tab.id;

  try {
    if (rawUrl?.trim()) {
      const target = normalizeInputUrl(rawUrl);
      await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45000 });
      tab.url = page.url();
      tab.title = await page.title().catch(() => tab.title);
    }
    await page.bringToFront().catch(() => undefined);
    return { tab: tabInfo(managed, tab), tabs: getSessionTabs(session.id) };
  } catch (error) {
    await page.close().catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    throw new BrowserSessionError(`Could not open that page: ${message.slice(0, 400)}`, "navigation_failed");
  }
}

export async function activateSessionTab(id: string, tabId: string): Promise<BrowserTab[]> {
  const managed = sessions.get(id);
  if (!managed) throw new BrowserSessionError("Open the browser session first.", "not_open");
  const tab = managed.tabs.get(tabId);
  if (!tab || tab.page.isClosed()) throw new BrowserSessionError("That tab is no longer open.", "tab_not_found");
  await tab.page.bringToFront().catch(() => undefined);
  managed.activeTabId = tab.id;
  return getSessionTabs(id);
}

export async function closeSessionTab(id: string, tabId: string): Promise<BrowserTab[]> {
  const managed = sessions.get(id);
  if (!managed) throw new BrowserSessionError("Open the browser session first.", "not_open");
  const tab = managed.tabs.get(tabId);
  if (!tab) throw new BrowserSessionError("That tab is no longer open.", "tab_not_found");
  await tab.page.close().catch(() => undefined);
  return getSessionTabs(id);
}

/**
 * Opens Google's account page in a visible tab so the person can sign in
 * manually. Relay never reads the password field, cookies, or tokens.
 */
export async function openAccountLogin(
  session: SessionDescriptor,
  options: BrowserLaunchOptions = {},
): Promise<{ tab: BrowserTab; tabs: BrowserTab[] }> {
  return openSessionTab(session, "https://accounts.google.com/", { ...options, headless: false });
}

/**
 * Checks whether the dedicated profile is currently signed in by navigating a
 * temporary tab to Google's account overview and reading the final URL only.
 * It does not inspect credentials or cookies.
 */
export async function checkGoogleAccount(
  session: SessionDescriptor,
  options: BrowserLaunchOptions = {},
): Promise<BrowserAccountCheck> {
  const { context } = await ensurePage(session, { ...options, headless: false });
  const page = await context.newPage();
  const checkedAt = new Date().toISOString();
  try {
    await page.goto("https://myaccount.google.com/", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(1500);
    const url = page.url();
    const hostname = new URL(url).hostname;
    const signedOut =
      hostname === "accounts.google.com" ||
      (hostname === "www.google.com" && url.includes("/account/about"));
    if (hostname === "myaccount.google.com") {
      return {
        provider: "google",
        state: "signed_in",
        url,
        detail: "This profile is signed in to a Google account.",
        checkedAt,
      };
    }
    if (signedOut) {
      return {
        provider: "google",
        state: "signed_out",
        url,
        detail: "Google asked for a sign-in. Use Connect account and sign in manually in the Chrome window.",
        checkedAt,
      };
    }
    return {
      provider: "google",
      state: "unknown",
      url,
      detail: "Google returned an unexpected page, so Relay could not determine the sign-in state.",
      checkedAt,
    };
  } catch (error) {
    return {
      provider: "google",
      state: "unknown",
      url: page.url(),
      detail: `Could not check the Google session: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`,
      checkedAt,
    };
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function getBrowserEnvironment(): Promise<{
  chrome: BrowserAvailability;
  chromium: BrowserAvailability;
}> {
  return { chrome: await detectChrome(), chromium: detectChromium() };
}

/**
 * Returns a compact, stable description of visible interactive elements.
 * It deliberately makes no semantic claim about what a button does.
 */
function extractPageData() {
  const visible = (element: Element): boolean => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return (
      rect.width > 2 &&
      rect.height > 2 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      style.opacity !== "0"
    );
  };

  const clean = (value: string | null | undefined, max = 140): string =>
    (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  const labelFor = (element: Element): string => {
    const id = element.getAttribute("id");
    if (id) {
      const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label?.textContent) return clean(label.textContent);
    }
    const wrapper = element.closest("label");
    if (wrapper?.textContent) return clean(wrapper.textContent);
    const aria = element.getAttribute("aria-labelledby");
    if (aria) {
      const text = aria
        .split(/\s+/)
        .map((part) => document.getElementById(part)?.textContent ?? "")
        .join(" ");
      if (text.trim()) return clean(text);
    }
    return "";
  };

  const roleOf = (element: Element): string => {
    const explicit = element.getAttribute("role");
    if (explicit) return explicit;
    const tag = element.tagName.toLowerCase();
    if (tag === "button") return "button";
    if (tag === "a") return "link";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      const type = (element.getAttribute("type") ?? "text").toLowerCase();
      if (type === "checkbox") return "checkbox";
      if (type === "radio") return "radio";
      if (type === "submit" || type === "button") return "button";
      return "textbox";
    }
    return tag;
  };

  const nameOf = (element: Element): string => {
    const aria = clean(element.getAttribute("aria-label"));
    if (aria) return aria;
    const labelled = labelFor(element);
    if (labelled) return labelled;
    const text = clean((element as HTMLElement).innerText || element.textContent);
    if (text) return text;
    return clean(element.getAttribute("placeholder") || element.getAttribute("name") || element.getAttribute("title"));
  };

  const cssPath = (element: Element): { value: string; nth?: number } => {
    const testId = element.getAttribute("data-testid");
    if (testId) return { value: testId };
    if (element.id && !/\d{4,}/.test(element.id)) return { value: `#${CSS.escape(element.id)}` };
    const name = element.getAttribute("name");
    const tag = element.tagName.toLowerCase();
    if (name) return { value: `${tag}[name="${CSS.escape(name)}"]` };
    const parts: string[] = [];
    let current: Element | null = element;
    let depth = 0;
    while (current && current !== document.body && depth < 3) {
      const parent: Element | null = current.parentElement;
      const tagName = current.tagName.toLowerCase();
      if (!parent) break;
      const siblings = Array.from(parent.children).filter((child) => child.tagName === current!.tagName);
      const index = siblings.indexOf(current) + 1;
      parts.unshift(`${tagName}:nth-of-type(${index})`);
      current = parent;
      depth++;
    }
    return { value: parts.length ? `body > ${parts.join(" > ")}` : tag };
  };

  const locatorFor = (element: Element) => {
    const testId = element.getAttribute("data-testid");
    if (testId) return { by: "testid" as const, value: testId };
    const role = roleOf(element);
    const name = nameOf(element);
    if (name && ["button", "link", "checkbox", "radio", "tab", "menuitem", "combobox"].includes(role)) {
      return { by: "role" as const, value: name, role };
    }
    const placeholder = clean(element.getAttribute("placeholder"));
    if (placeholder) return { by: "placeholder" as const, value: placeholder };
    const label = labelFor(element);
    if (label) return { by: "label" as const, value: label };
    if (name) return { by: "text" as const, value: name };
    const fallback = cssPath(element);
    return fallback.nth !== undefined
      ? { by: "css" as const, value: fallback.value, nth: fallback.nth }
      : { by: "css" as const, value: fallback.value };
  };

  const selector = "button, a, input, textarea, select, [role='button'], [role='link'], [role='tab'], [role='menuitem'], [role='checkbox'], [role='switch']";
  const seen = new Set<Element>();
  const elements: Array<{
    id: string;
    kind: "button" | "link" | "input" | "textarea" | "select" | "checkbox" | "other";
    tag: string;
    role?: string;
    name: string;
    placeholder?: string;
    type?: string;
    href?: string;
    disabled?: boolean;
    locator: ReturnType<typeof locatorFor>;
  }> = [];

  for (const element of Array.from(document.querySelectorAll(selector))) {
    if (seen.has(element)) continue;
    seen.add(element);
    if (!visible(element)) continue;
    const tag = element.tagName.toLowerCase();
    const type = (element.getAttribute("type") ?? "").toLowerCase();
    if (tag === "input" && type === "hidden") continue;
    const role = element.getAttribute("role") ?? undefined;
    const name = nameOf(element);
    const isLink = tag === "a" || role === "link";
    const isField = tag === "input" || tag === "textarea" || tag === "select";
    const kind = isLink
      ? "link"
      : isField
        ? type === "checkbox" || type === "radio"
          ? "checkbox"
          : tag === "select"
            ? "select"
            : tag === "textarea"
              ? "textarea"
              : "input"
        : "button";
    elements.push({
      id: `el-${elements.length + 1}`,
      kind,
      tag,
      role,
      name: name || `${kind} ${elements.length + 1}`,
      placeholder: clean(element.getAttribute("placeholder")) || undefined,
      type: type || undefined,
      href: isLink ? (element as HTMLAnchorElement).href : undefined,
      disabled: (element as HTMLButtonElement).disabled || element.getAttribute("aria-disabled") === "true",
      locator: locatorFor(element),
    });
    if (elements.length >= 120) break;
  }

  const forms = Array.from(document.querySelectorAll("form"))
    .slice(0, 20)
    .map((form, index) => {
      const fields = Array.from(form.querySelectorAll("input, textarea, select"))
        .filter((field) => (field.getAttribute("type") ?? "").toLowerCase() !== "hidden")
        .slice(0, 30)
        .map((field, fieldIndex) => {
          const input = field as HTMLInputElement;
          return {
            id: `field-${index}-${fieldIndex}`,
            kind: (field.tagName.toLowerCase() === "select"
              ? "select"
              : field.tagName.toLowerCase() === "textarea"
                ? "textarea"
                : (field.getAttribute("type") ?? "").toLowerCase() === "checkbox"
                  ? "checkbox"
                  : "input") as "input" | "textarea" | "select" | "checkbox",
            name: nameOf(field) || input.name || `Field ${fieldIndex + 1}`,
            placeholder: clean(field.getAttribute("placeholder")) || undefined,
            type: clean(field.getAttribute("type")) || undefined,
            required: input.required,
            locator: locatorFor(field),
          };
        });
      return {
        id: `form-${index + 1}`,
        name: clean(form.getAttribute("aria-label") || form.getAttribute("name") || form.id) || undefined,
        action: form.getAttribute("action") || undefined,
        method: form.getAttribute("method") || undefined,
        fields,
      };
    });

  const description =
    document.querySelector('meta[name="description"]')?.getAttribute("content") ??
    document.querySelector('meta[property="og:description"]')?.getAttribute("content") ??
    undefined;

  return {
    title: clean(document.title, 200),
    description: clean(description, 400) || undefined,
    text: clean(document.body?.innerText ?? "", 6000),
    elements,
    forms,
  };
}

const RECORDER_INSTALL = () => {
  const w = window as unknown as { __relayRecorder?: boolean; __relayRecord?: (payload: unknown) => void };
  if (w.__relayRecorder) return;
  w.__relayRecorder = true;

  const clean = (value: string | null | undefined, max = 120) =>
    (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  const findLabel = (element: Element) => {
    const id = element.getAttribute("id");
    if (id) {
      const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label?.textContent) return clean(label.textContent);
    }
    const wrapper = element.closest("label");
    if (wrapper?.textContent) return clean(wrapper.textContent);
    return "";
  };

  const describe = (target: Element | null) => {
    if (!target) return null;
    const element = target.closest("button, a, input, textarea, select, [role='button'], [role='link'], [role='tab'], [role='menuitem']");
    if (!element) return null;
    const tag = element.tagName.toLowerCase();
    const type = (element.getAttribute("type") ?? "").toLowerCase();
    if (type === "password") return null;
    const name =
      clean(element.getAttribute("aria-label")) ||
      findLabel(element) ||
      clean((element as HTMLElement).innerText || element.textContent) ||
      clean(element.getAttribute("placeholder")) ||
      clean(element.getAttribute("name")) ||
      tag;
    const testId = element.getAttribute("data-testid");
    let locator: Record<string, unknown>;
    if (testId) {
      locator = { by: "testid", value: testId };
    } else {
      const explicitRole = element.getAttribute("role");
      const role =
        explicitRole ||
        (tag === "button"
          ? "button"
          : tag === "a"
            ? "link"
            : tag === "select"
              ? "combobox"
              : tag === "input" || tag === "textarea"
                ? "textbox"
                : null);
      if (role && name && ["button", "link", "tab", "menuitem", "checkbox", "combobox"].includes(role)) {
        locator = { by: "role", value: name, role };
      } else if (element.getAttribute("placeholder")) {
        locator = { by: "placeholder", value: clean(element.getAttribute("placeholder")) };
      } else {
        locator = { by: "text", value: name };
      }
    }
    const href = tag === "a" ? (element as HTMLAnchorElement).href : undefined;
    return {
      kind:
        tag === "a"
          ? "link"
          : tag === "select"
            ? "select"
            : tag === "textarea"
              ? "textarea"
              : tag === "input"
                ? type === "checkbox"
                  ? "checkbox"
                  : "input"
                : "button",
      name,
      locator,
      href,
    };
  };

  const send = (action: "click" | "focus", target: Element | null) => {
    const described = describe(target);
    if (!described) return;
    w.__relayRecord?.({
      action,
      ...described,
      at: new Date().toISOString(),
      pageUrl: location.href,
    });
  };

  document.addEventListener(
    "click",
    (event) => {
      send("click", event.target as Element | null);
    },
    true,
  );
  document.addEventListener(
    "focusin",
    (event) => {
      const target = event.target as Element | null;
      if (!target) return;
      const tag = target.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") send("focus", target);
    },
    true,
  );
};

async function installRecorder(context: BrowserContext, sessionId: string): Promise<void> {
  await context.exposeBinding("__relayRecord", (_source, payload: unknown) => {
    const managed = sessions.get(sessionId);
    if (!managed || !managed.recording) return;
    if (!payload || typeof payload !== "object") return;
    const data = payload as Record<string, unknown>;
    if (data.action !== "click" && data.action !== "focus") return;
    if (managed.recorded.length >= 100) return;
    const locator = (data.locator ?? {}) as RecordedInteraction["locator"];
    if (!locator || typeof locator.value !== "string") return;
    managed.recorded.push({
      id: `rec-${managed.recorded.length + 1}`,
      action: data.action,
      kind: (typeof data.kind === "string" ? data.kind : "other") as RecordedInteraction["kind"],
      name: typeof data.name === "string" ? data.name.slice(0, 160) : "Element",
      locator,
      href: typeof data.href === "string" ? data.href : undefined,
      at: new Date().toISOString(),
    });
  });
  await context.addInitScript(RECORDER_INSTALL);
}

export function startRecording(sessionId: string): void {
  const managed = sessions.get(sessionId);
  if (!managed) {
    throw new BrowserSessionError("Open the browser session before recording.", "not_open");
  }
  managed.recording = true;
  managed.recorded = [];
  for (const page of managed.context.pages()) {
    page.evaluate(RECORDER_INSTALL).catch(() => undefined);
  }
}

export function stopRecording(sessionId: string): void {
  const managed = sessions.get(sessionId);
  if (managed) managed.recording = false;
}

export function getRecording(sessionId: string): { recording: boolean; interactions: RecordedInteraction[] } {
  const managed = sessions.get(sessionId);
  return {
    recording: managed?.recording ?? false,
    interactions: managed?.recorded ?? [],
  };
}

export function clearRecording(sessionId: string): void {
  const managed = sessions.get(sessionId);
  if (managed) managed.recorded = [];
}
