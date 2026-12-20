import { describe, expect, it } from "vitest";
import { resolvePreferences } from "../lib/preferences";

describe("resolvePreferences", () => {
  it("defaults insecure loopback HTTP to disabled", () => {
    expect(resolvePreferences({}).allowInsecureLoopback).toBe(false);
    expect(resolvePreferences({ allowInsecureLoopback: false }).allowInsecureLoopback).toBe(false);
  });

  it("enables the explicit development exception only when set", () => {
    expect(resolvePreferences({ allowInsecureLoopback: true }).allowInsecureLoopback).toBe(true);
  });

  it("preserves existing api mode and search limit defaults", () => {
    expect(resolvePreferences({})).toEqual({ apiMode: "auto", searchLimit: 50, allowInsecureLoopback: false });
    expect(resolvePreferences({ apiMode: "json2", searchLimit: "100" })).toEqual({
      apiMode: "json2",
      searchLimit: 100,
      allowInsecureLoopback: false,
    });
  });
});
