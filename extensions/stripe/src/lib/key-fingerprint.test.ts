import { describe, expect, it } from "vitest";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";

/** Built at runtime: no key-shaped literals in source (see AGENTS.md). */
const fakeKey = (body: string) => ["sk", "test", body].join("_");

describe("getKeyFingerprint", () => {
  it("is stable, short and does not contain the key", () => {
    const fp = getKeyFingerprint(fakeKey("FAKE123"));
    expect(fp).toBe(getKeyFingerprint(fakeKey("FAKE123")));
    expect(fp).toMatch(/^[0-9a-f]{16}$/);
    expect(fp).not.toContain("FAKE123");
  });
  it("differs between keys", () => expect(getKeyFingerprint(fakeKey("A"))).not.toBe(getKeyFingerprint(fakeKey("B"))));
  it("handles missing keys", () => {
    expect(getKeyFingerprint(undefined)).toBe("none");
    expect(getKeyFingerprint("")).toBe("none");
  });
});
