import { describe, expect, it } from "vitest";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";

describe("getKeyFingerprint", () => {
  it("is stable, short and does not contain the key", () => {
    const fp = getKeyFingerprint("sk_test_abc123");
    expect(fp).toBe(getKeyFingerprint("sk_test_abc123"));
    expect(fp).toMatch(/^[0-9a-f]{16}$/);
    expect(fp).not.toContain("abc123");
  });
  it("differs between keys", () => expect(getKeyFingerprint("sk_test_a")).not.toBe(getKeyFingerprint("sk_test_b")));
  it("handles missing keys", () => {
    expect(getKeyFingerprint(undefined)).toBe("none");
    expect(getKeyFingerprint("")).toBe("none");
  });
});
