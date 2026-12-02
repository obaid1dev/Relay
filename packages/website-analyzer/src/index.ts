import { chromium, type BrowserContext, type Page } from "playwright";
import type { RecordedInteraction, WebsiteInspection } from "@relay/shared";

export interface SessionDescriptor {
  id: string;
  name: string;
  profilePath: string;
}

interface ManagedSession {
  descriptor: SessionDescriptor;
  context: BrowserContext;
  openedAt: string;
  recording: boolean;
  recorded: RecordedInteraction[];
}

const sessions = new Map<string, ManagedSession>();
const closing = new Set<string>();

export class BrowserSessionError extends Error {
  code: string;
  constructor(message: string, code = "browser_error") {
    super(message);
    this.name = "BrowserSessionError";
    this.code = code;
  }
}

function friendlyLaunchError(error: unknown): BrowserSessionError {
  const message = error instanceof Error ? error.message : String(error);
  if (/Executable doesn't exist|browserType.launch/i.test(message)) {
    return new BrowserSessionError(
      "Playwright Chromium is not installed. Run `npx playwright install chromium` in the Relay folder and try again.",
      "chromium_missing",
    );
  }
  if (/ProcessSingleton|SingletonLock|EBUSY|profile.*(use|lock)|in use/i.test(message)) {
    return new BrowserSessionError(
      "That browser profile is already in use by another Chromium process. Close the other browser window, then reopen this session.",
      "profile_locked",
    );
  }
  return new BrowserSessionError(`Chromium could not be launched: ${message.slice(0, 500)}`, "launch_failed");
}

export function isSessionOpen(id: string): boolean {
  return sessions.has(id);
}

export function getOpenSessionUrl(id: string): string | undefined {
  const managed = sessions.get(id);
  return managed?.context.pages()[0]?.url();
}

export async function openBrowserSession(session: SessionDescriptor): Promise<{ currentUrl?: string }> {
  const existing = sessions.get(session.id);
  if (existing) {
    const page = existing.context.pages()[0];
    return { currentUrl: page?.url() };
  }

  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(session.profilePath, {
      headless: false,
      viewport: { width: 1360, height: 900 },
      args: ["--no-first-run", "--no-default-browser-check", "--disable-features=Translate"],
    });
  } catch (error) {
    throw friendlyLaunchError(error);
  }

  const managed: ManagedSession = {
    descriptor: session,
    context,
    openedAt: new Date().toISOString(),
    recording: false,
    recorded: [],
  };
  sessions.set(session.id, managed);

  await installRecorder(context, session.id);

  context.on("close", () => {
    sessions.delete(session.id);
    closing.delete(session.id);
  });

  const page = context.pages()[0] ?? (await context.newPage());
  page.on("framenavigated", () => undefined);
  return { currentUrl: page.url() };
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

async function ensurePage(session: SessionDescriptor): Promise<{ page: Page; context: BrowserContext }> {
  let managed = sessions.get(session.id);
  if (!managed) {
    await openBrowserSession(session);
    managed = sessions.get(session.id);
  }
  if (!managed) {
    throw new BrowserSessionError("The browser session could not be opened.", "open_failed");
  }
  const page = managed.context.pages()[0] ?? (await managed.context.newPage());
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
): Promise<{ url: string; title: string }> {
  const target = normalizeInputUrl(rawUrl);
  const { page } = await ensurePage(session);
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
): Promise<WebsiteInspection> {
  const target = normalizeInputUrl(rawUrl);
  const { page, context } = await ensurePage(session);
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
