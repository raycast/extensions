import { afterEach, describe, expect, it, vi } from "vitest";

import { getTotpCode } from "./totp";

describe("getTotpCode", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("generates the code of the RFC 6238 test vector", () => {
    vi.useFakeTimers({ now: 59_000 });
    expect(getTotpCode("otpauth://totp/Test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).toBe("287082");
  });

  it("throws on an invalid TOTP URL", () => {
    expect(() => getTotpCode("not a TOTP URL")).toThrow();
  });
});
