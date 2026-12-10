import { describe, expect, it } from "vitest";
import { assertScopeUnchanged, ScopeChangedError } from "@src/lib/scope-guard";

type Scope = { profileId: string; environment: "test" | "live"; keyFingerprint: string };
const same = (a: Scope, b: Scope) =>
  a.profileId === b.profileId && a.environment === b.environment && a.keyFingerprint === b.keyFingerprint;
const scope: Scope = { profileId: "default", environment: "test", keyFingerprint: "aaaa" };

describe("assertScopeUnchanged", () => {
  it("passes when the scope is the same", () => {
    expect(() => assertScopeUnchanged(scope, { ...scope }, same)).not.toThrow();
  });

  it.each([
    ["profile", { ...scope, profileId: "other" }],
    ["environment", { ...scope, environment: "live" as const }],
    ["key", { ...scope, keyFingerprint: "bbbb" }],
  ])("throws an AbortError when the %s changed", (_, current) => {
    let error: unknown;
    try {
      assertScopeUnchanged(scope, current, same);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ScopeChangedError);
    expect((error as Error).name).toBe("AbortError");
  });
});
