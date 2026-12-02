import { describe, expect, it } from "vitest";
import {
  emptyInputSchema,
  isDestructiveMethod,
  sanitizeToolName,
  slugify,
  titleFromName,
  uniqueName,
} from "@relay/shared";

describe("slugify", () => {
  it("produces a filesystem-safe slug", () => {
    expect(slugify("Relay Demo Catalog")).toBe("relay-demo-catalog");
    expect(slugify("  Spaced   Out  Name ")).toBe("spaced-out-name");
    expect(slugify("Ünïcode & Symbols!")).toBe("unicode-symbols");
  });

  it("returns an empty string when nothing usable remains", () => {
    // Callers fall back to "mcp-server" (see the project route and wizard).
    expect(slugify("!!!")).toBe("");
  });
});

describe("sanitizeToolName", () => {
  it("keeps letters, numbers, underscore and dash", () => {
    expect(sanitizeToolName("list_products")).toBe("list_products");
    expect(sanitizeToolName("Get-Product 2")).toBe("Get-Product_2");
  });

  it("strips leading and trailing separators", () => {
    expect(sanitizeToolName("__tool__")).toBe("tool");
    expect(sanitizeToolName("!!!")).toBe("tool");
  });
});

describe("uniqueName", () => {
  it("suffixes collisions", () => {
    const taken = new Set<string>(["list_products"]);
    expect(uniqueName("list_products", taken)).toBe("list_products_2");
    taken.add("list_products_2");
    expect(uniqueName("list_products", taken)).toBe("list_products_3");
  });
});

describe("titleFromName", () => {
  it("humanizes snake and kebab case", () => {
    expect(titleFromName("list_products")).toBe("List products");
    expect(titleFromName("archive-product")).toBe("Archive product");
  });
});

describe("isDestructiveMethod", () => {
  it("treats DELETE as destructive", () => {
    expect(isDestructiveMethod("GET")).toBe(false);
    expect(isDestructiveMethod("POST")).toBe(false);
    expect(isDestructiveMethod("delete")).toBe(true);
  });
});

describe("emptyInputSchema", () => {
  it("is an object schema with no arguments", () => {
    expect(emptyInputSchema()).toMatchObject({
      type: "object",
      properties: {},
      required: [],
    });
  });
});
