import { describe, expect, it } from "vitest";
import { validateConfig } from "../src/lib/validate";
import { fixture, loadBundledSchema } from "./helpers";

const schema = loadBundledSchema("config");

describe("validateConfig", () => {
  it("accepts the V2 fixture", () => {
    const result = validateConfig(schema, fixture("v2-config.jsonc"));
    expect(result.issues).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("accepts the V1 fixture (outdated keys are still valid)", () => {
    expect(validateConfig(schema, fixture("v1-config.jsonc")).valid).toBe(true);
  });

  it("reports bad enum values with their path", () => {
    const result = validateConfig(schema, { update: "sometimes" });
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.label === "update")).toBe(true);
  });

  it("reports unknown top-level keys", () => {
    const result = validateConfig(schema, { notARealKey: 1 });
    expect(result.issues).toContainEqual(expect.objectContaining({ label: "notARealKey" }));
  });
});
