import crypto from "node:crypto";
import { readFile, writeFile, chmod } from "node:fs/promises";
import { paths } from "./config.js";

let cachedKey: Buffer | undefined;

async function loadKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  try {
    const raw = await readFile(paths.secretsKey, "utf8");
    const decoded = Buffer.from(raw.trim(), "base64");
    if (decoded.length !== 32) throw new Error("Invalid local key length.");
    cachedKey = decoded;
    return decoded;
  } catch {
    const key = crypto.randomBytes(32);
    await writeFile(paths.secretsKey, key.toString("base64"), { encoding: "utf8", mode: 0o600 });
    await chmod(paths.secretsKey, 0o600).catch(() => undefined);
    cachedKey = key;
    return key;
  }
}

export interface EncryptedValue {
  ciphertext: string;
  iv: string;
  tag: string;
}

export async function encryptSecret(plaintext: string): Promise<EncryptedValue> {
  const key = await loadKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export async function decryptSecret(value: EncryptedValue): Promise<string> {
  const key = await loadKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 2)}••••••••${value.slice(-2)}`;
}
