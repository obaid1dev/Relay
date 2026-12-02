import { describe, expect, it } from "vitest";
import {
  assertRemoteUrlSafe,
  isPrivateAddress,
  parseHttpUrl,
  UnsafeUrlError,
} from "@relay/api-analyzer";

describe("isPrivateAddress", () => {
  it("flags loopback and RFC1918 ranges", () => {
    for (const address of [
      "127.0.0.1",
      "127.9.9.9",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.10",
      "169.254.169.254",
      "0.0.0.0",
      "100.64.0.1",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("allows public addresses", () => {
    for (const address of ["1.1.1.1", "8.8.8.8", "93.184.216.34", "172.32.0.1"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });

  it("flags IPv6 loopback, ULA and link-local", () => {
    expect(isPrivateAddress("::1")).toBe(true);
    expect(isPrivateAddress("fd00::1")).toBe(true);
    expect(isPrivateAddress("fe80::1")).toBe(true);
    expect(isPrivateAddress("2606:4700:4700::1111")).toBe(false);
  });
});

describe("parseHttpUrl", () => {
  it("accepts http and https", () => {
    expect(parseHttpUrl("https://example.com/spec.json").hostname).toBe("example.com");
    expect(parseHttpUrl("http://127.0.0.1:8080/openapi.json").port).toBe("8080");
  });

  it("rejects unsupported protocols", () => {
    expect(() => parseHttpUrl("file:///etc/passwd")).toThrow(UnsafeUrlError);
    expect(() => parseHttpUrl("ftp://example.com/spec.json")).toThrow(UnsafeUrlError);
    expect(() => parseHttpUrl("javascript:alert(1)")).toThrow(UnsafeUrlError);
  });

  it("rejects embedded credentials", () => {
    expect(() => parseHttpUrl("https://user:pass@example.com/spec.json")).toThrow(/credentials/i);
  });

  it("rejects garbage", () => {
    expect(() => parseHttpUrl("not a url")).toThrow(UnsafeUrlError);
  });
});

describe("assertRemoteUrlSafe", () => {
  it("blocks localhost", async () => {
    await expect(assertRemoteUrlSafe("http://localhost:4318/spec.json")).rejects.toThrow(UnsafeUrlError);
  });

  it("blocks private IP literals", async () => {
    await expect(assertRemoteUrlSafe("http://192.168.0.5/spec.json")).rejects.toThrow(/private or local/i);
    await expect(assertRemoteUrlSafe("http://[::1]/spec.json")).rejects.toThrow(UnsafeUrlError);
  });

  it("allows private literals when explicitly opted in", async () => {
    const url = await assertRemoteUrlSafe("http://127.0.0.1:9090/spec.json", { allowPrivate: true });
    expect(url.hostname).toBe("127.0.0.1");
  });
});
