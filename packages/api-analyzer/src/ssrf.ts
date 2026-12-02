import dns from "node:dns/promises";
import net from "node:net";

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function ipv4ToNumber(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inCidr4(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipv4ToNumber(ip) & mask) === (ipv4ToNumber(base) & mask);
}

export function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    return (
      inCidr4(address, "0.0.0.0", 8) ||
      inCidr4(address, "10.0.0.0", 8) ||
      inCidr4(address, "100.64.0.0", 10) ||
      inCidr4(address, "127.0.0.0", 8) ||
      inCidr4(address, "169.254.0.0", 16) ||
      inCidr4(address, "172.16.0.0", 12) ||
      inCidr4(address, "192.0.0.0", 24) ||
      inCidr4(address, "192.168.0.0", 16) ||
      inCidr4(address, "198.18.0.0", 15) ||
      inCidr4(address, "224.0.0.0", 4) ||
      inCidr4(address, "240.0.0.0", 4)
    );
  }
  if (net.isIPv6(address)) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("::ffff:")) {
      const v4 = lower.slice(7);
      if (net.isIPv4(v4)) return isPrivateAddress(v4);
    }
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    if (lower.startsWith("ff")) return true;
    if (lower.startsWith("2001:db8")) return true;
    return false;
  }
  return true;
}

export function parseHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That is not a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http and https URLs are supported.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed.");
  }
  if (!url.hostname) {
    throw new UnsafeUrlError("The URL is missing a hostname.");
  }
  return url;
}

/**
 * Validates a remote URL before Relay fetches it. This protects the local
 * machine from being used to reach private networks (SSRF).
 */
export async function assertRemoteUrlSafe(
  raw: string,
  options: { allowPrivate?: boolean } = {},
): Promise<URL> {
  const url = parseHttpUrl(raw);
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new UnsafeUrlError(
      "Local and private network addresses are blocked for remote specifications. Paste the specification instead.",
    );
  }

  if (net.isIP(hostname) && !options.allowPrivate && isPrivateAddress(hostname)) {
    throw new UnsafeUrlError(
      "That address points to a private or local network. Paste the specification instead, or enable local network specs in Settings.",
    );
  }

  if (!net.isIP(hostname)) {
    let records: { address: string; family: number }[];
    try {
      records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new UnsafeUrlError(`Could not resolve ${hostname}. Check the URL and your connection.`);
    }
    if (!records.length) {
      throw new UnsafeUrlError(`Could not resolve ${hostname}.`);
    }
    if (!options.allowPrivate) {
      const unsafe = records.find((record) => isPrivateAddress(record.address));
      if (unsafe) {
        throw new UnsafeUrlError(
          "That hostname resolves to a private or local address. Relay blocks remote specifications on private networks.",
        );
      }
    }
  }

  return url;
}

export interface SafeFetchResult {
  text: string;
  finalUrl: string;
  contentType: string;
}

const MAX_BYTES = 6 * 1024 * 1024;

export async function fetchTextSafe(
  raw: string,
  options: { allowPrivate?: boolean; timeoutMs?: number; maxRedirects?: number } = {},
): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? 4;
  let current = await assertRemoteUrlSafe(raw, { allowPrivate: options.allowPrivate });

  for (let redirect = 0; redirect <= maxRedirects; redirect++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    try {
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          accept: "application/json, application/yaml, text/yaml, text/plain;q=0.9, */*;q=0.5",
          "user-agent": "Relay/0.1 (+local MCP generator)",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new UnsafeUrlError("The server returned an empty redirect.");
        current = await assertRemoteUrlSafe(new URL(location, current).toString(), {
          allowPrivate: options.allowPrivate,
        });
        continue;
      }

      if (!response.ok) {
        throw new Error(`The server returned HTTP ${response.status} ${response.statusText}.`);
      }

      const contentType = response.headers.get("content-type") ?? "";
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The server returned an empty response.");

      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new Error("The remote document is larger than 6 MB.");
        }
        chunks.push(value);
      }
      const text = Buffer.concat(chunks).toString("utf8");
      return { text, finalUrl: current.toString(), contentType };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("The request timed out after 15 seconds.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new UnsafeUrlError("Too many redirects.");
}
