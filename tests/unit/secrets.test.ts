import { mkdtemp, mkdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let dir: string;
let cryptoModule: typeof import("../../apps/backend/src/crypto.js");

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "relay-secrets-"));
  process.env.RELAY_HOME = dir;
  vi.resetModules();
  cryptoModule = await import("../../apps/backend/src/crypto.js");
});

afterAll(async () => {
  delete process.env.RELAY_HOME;
  await rm(dir, { recursive: true, force: true });
});

describe("secret encryption", () => {
  it("round-trips a secret with AES-256-GCM", async () => {
    const secret = "sk-live-abcdef0123456789";
    const encrypted = await cryptoModule.encryptSecret(secret);

    expect(encrypted.ciphertext).not.toContain(secret);
    expect(encrypted.iv).toHaveLength(16);
    expect(encrypted.tag).toHaveLength(24);

    const decrypted = await cryptoModule.decryptSecret(encrypted);
    expect(decrypted).toBe(secret);
  });

  it("uses a fresh IV for every encryption", async () => {
    const first = await cryptoModule.encryptSecret("same-value");
    const second = await cryptoModule.encryptSecret("same-value");
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("fails closed when the ciphertext is tampered with", async () => {
    const encrypted = await cryptoModule.encryptSecret("original");
    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from("tampered").toString("base64"),
    };
    await expect(cryptoModule.decryptSecret(tampered)).rejects.toThrow();
  });

  it("stores the local key with restrictive contents", async () => {
    await cryptoModule.encryptSecret("touch-key");
    const keyPath = path.join(dir, "secret.key");
    const raw = await readFile(keyPath, "utf8");
    const decoded = Buffer.from(raw.trim(), "base64");
    expect(decoded).toHaveLength(32);
  });
});

describe("maskSecret", () => {
  it("hides all but the edges of long secrets", () => {
    expect(cryptoModule.maskSecret("sk-1234567890abcd")).toBe("sk••••••••cd");
  });

  it("fully masks short secrets", () => {
    expect(cryptoModule.maskSecret("short")).toBe("••••••••");
    expect(cryptoModule.maskSecret("")).toBe("");
  });
});
