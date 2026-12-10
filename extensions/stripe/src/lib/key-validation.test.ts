import { describe, expect, it } from "vitest";
import {
  checkKeyAccount,
  classifyStripeError,
  describeKey,
  getAccountDisplayName,
  INVALID_KEY_MESSAGE,
  isRestrictedKey,
  resolveAccountId,
  safeErrorMessage,
  suggestReadOnly,
  validateApiKeyInput,
} from "@src/lib/key-validation";

/** Builds fake Stripe-shaped keys at runtime so no key-shaped literal lives in the source. */
const fakeKey = (type: string, mode: "test" | "live" | null, body = "FAKE0abcdefghijklmnop") =>
  [type, mode, body].filter((part) => part !== null).join("_");

const stripeError = (type: string, statusCode: number, message = "boom") =>
  Object.assign(new Error(message), { type, statusCode });

describe("describeKey", () => {
  it("reads kind and environment from the prefix", () => {
    expect(describeKey(fakeKey("sk", "test"))).toEqual({ kind: "secret", environment: "test" });
    expect(describeKey(fakeKey("rk", "live"))).toEqual({ kind: "restricted", environment: "live" });
    expect(describeKey(fakeKey("pk", "live"))).toEqual({ kind: "publishable", environment: "live" });
    expect(describeKey(fakeKey("whsec", null))).toEqual({ kind: "webhook-secret" });
    expect(describeKey("hello")).toEqual({ kind: "unknown" });
  });

  it("isRestrictedKey", () => {
    expect(isRestrictedKey(fakeKey("rk", "test"))).toBe(true);
    expect(isRestrictedKey(fakeKey("sk", "test"))).toBe(false);
    expect(isRestrictedKey(undefined)).toBe(false);
  });
});

describe("validateApiKeyInput", () => {
  it("accepts an empty field", () => {
    expect(validateApiKeyInput("", "test")).toEqual({ ok: true, key: undefined });
    expect(validateApiKeyInput("   ", "live")).toEqual({ ok: true, key: undefined });
    expect(validateApiKeyInput(undefined, "live")).toEqual({ ok: true, key: undefined });
  });

  it("trims surrounding whitespace", () => {
    const key = fakeKey("sk", "test");
    expect(validateApiKeyInput(`  ${key}\n`, "test")).toEqual({ ok: true, key });
  });

  it("accepts secret and restricted keys in their own slot", () => {
    expect(validateApiKeyInput(fakeKey("sk", "live"), "live").ok).toBe(true);
    expect(validateApiKeyInput(fakeKey("rk", "live"), "live").ok).toBe(true);
    expect(validateApiKeyInput(fakeKey("rk", "test"), "test").ok).toBe(true);
  });

  it("rejects publishable keys with a clear message", () => {
    const result = validateApiKeyInput(fakeKey("pk", "test"), "test");
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toMatch(/^Publishable keys can't read data/);
  });

  it("rejects a key in the wrong environment slot", () => {
    const live = validateApiKeyInput(fakeKey("sk", "live"), "test");
    expect(!live.ok && live.error).toMatch(/This is a Live key/);
    const test = validateApiKeyInput(fakeKey("rk", "test"), "live");
    expect(!test.ok && test.error).toMatch(/This is a Test key/);
  });

  it("rejects webhook secrets, unknown formats and keys with inner whitespace", () => {
    expect(validateApiKeyInput(fakeKey("whsec", null), "test").ok).toBe(false);
    expect(validateApiKeyInput("not-a-key", "test").ok).toBe(false);
    expect(validateApiKeyInput(`${fakeKey("sk", "test")} extra`, "test").ok).toBe(false);
  });

  it("never echoes the key in an error", () => {
    const body = "SECRETBODY123456789";
    for (const [type, mode, slot] of [
      ["pk", "test", "test"],
      ["sk", "live", "test"],
      ["xx", "test", "test"],
    ] as const) {
      const result = validateApiKeyInput(fakeKey(type, mode, body), slot);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).not.toContain(body);
    }
  });
});

describe("classifyStripeError", () => {
  it("classifies by SDK type and status code", () => {
    expect(classifyStripeError(stripeError("StripeAuthenticationError", 401))).toBe("authentication");
    expect(classifyStripeError({ statusCode: 401 })).toBe("authentication");
    expect(classifyStripeError(stripeError("StripePermissionError", 403))).toBe("permission");
    expect(classifyStripeError({ statusCode: 403 })).toBe("permission");
    expect(classifyStripeError(stripeError("StripeRateLimitError", 429))).toBe("rate-limit");
    expect(classifyStripeError({ type: "StripeConnectionError" })).toBe("connection");
    expect(classifyStripeError(new TypeError("fetch failed"))).toBe("connection");
    expect(classifyStripeError(new Error("x"))).toBe("other");
    expect(classifyStripeError(null)).toBe("other");
  });
});

describe("safeErrorMessage", () => {
  it("redacts keys", () => {
    const key = fakeKey("sk", "live");
    expect(safeErrorMessage(new Error(`Invalid API Key provided: ${key}`))).toBe(
      "Invalid API Key provided: [redacted key]",
    );
    expect(safeErrorMessage(undefined, "fallback")).toBe("fallback");
  });
});

describe("getAccountDisplayName", () => {
  it("prefers the dashboard display name, then business name, then email", () => {
    expect(
      getAccountDisplayName({
        id: "acct_1",
        settings: { dashboard: { display_name: "Acme" } },
        business_profile: { name: "Acme GmbH" },
      }),
    ).toBe("Acme");
    expect(getAccountDisplayName({ id: "acct_1", business_profile: { name: "Acme GmbH" } })).toBe("Acme GmbH");
    expect(getAccountDisplayName({ id: "acct_1", email: "ops@example.com" })).toBe("ops@example.com");
    expect(getAccountDisplayName({ id: "acct_1", business_profile: { name: " " } })).toBeUndefined();
  });
});

describe("checkKeyAccount", () => {
  it("returns the account id and name", async () => {
    await expect(
      checkKeyAccount(async () => ({ id: "acct_123", business_profile: { name: "Acme" } })),
    ).resolves.toEqual({ status: "ok", accountId: "acct_123", displayName: "Acme" });
  });

  it("treats permission errors as a valid key without account details", async () => {
    await expect(
      checkKeyAccount(async () => {
        throw stripeError("StripePermissionError", 403);
      }),
    ).resolves.toEqual({ status: "no-permission" });
  });

  it("treats authentication errors as an invalid key, without echoing Stripe's message", async () => {
    const key = fakeKey("sk", "test");
    const result = await checkKeyAccount(async () => {
      throw stripeError("StripeAuthenticationError", 401, `Invalid API Key provided: ${key}`);
    });
    expect(result).toEqual({ status: "invalid", message: INVALID_KEY_MESSAGE });
  });

  it("reports other failures as unreachable, redacted", async () => {
    const key = fakeKey("rk", "live");
    const offline = await checkKeyAccount(async () => {
      throw stripeError("StripeConnectionError", 0);
    });
    expect(offline.status).toBe("unreachable");
    const other = await checkKeyAccount(async () => {
      throw new Error(`Weird failure for ${key}`);
    });
    expect(other).toEqual({ status: "unreachable", message: "Weird failure for [redacted key]" });
  });
});

describe("suggestReadOnly", () => {
  it("is on when any entered key is restricted", () => {
    expect(suggestReadOnly([fakeKey("rk", "test"), undefined])).toBe(true);
    expect(suggestReadOnly([fakeKey("sk", "test"), ` ${fakeKey("rk", "live")} `])).toBe(true);
    expect(suggestReadOnly([fakeKey("sk", "test"), fakeKey("sk", "live")])).toBe(false);
    expect(suggestReadOnly(["", null])).toBe(false);
  });
});

describe("resolveAccountId", () => {
  const ok = (accountId: string) => ({ status: "ok" as const, accountId });
  const noPermission = { status: "no-permission" as const };
  const unreachable = { status: "unreachable" as const, message: "offline" };

  it("takes the id from a readable Live key", () => {
    expect(resolveAccountId("acct_Old", { live: ok("acct_Live") }, true)).toEqual({
      accountId: "acct_Live",
      testAccountDiffers: false,
    });
  });

  it("keeps the Live id when only the Test key was rotated (sandbox ids differ)", () => {
    expect(resolveAccountId("acct_Live", { test: ok("acct_Sandbox") }, false)).toEqual({
      accountId: "acct_Live",
      testAccountDiffers: false,
    });
  });

  it("never takes the id from a Test key", () => {
    expect(resolveAccountId(undefined, { test: ok("acct_Sandbox") }, false).accountId).toBeUndefined();
  });

  it("clears the id when a changed Live key can't be read", () => {
    expect(resolveAccountId("acct_Old", { live: noPermission }, true).accountId).toBeUndefined();
    expect(resolveAccountId("acct_Old", { live: unreachable, test: ok("acct_X") }, true).accountId).toBeUndefined();
  });

  it("clears the id when the Live key was removed", () => {
    expect(resolveAccountId("acct_Old", {}, true).accountId).toBeUndefined();
  });

  it("flags a Test key from a different account but keeps the Live id", () => {
    expect(resolveAccountId(undefined, { live: ok("acct_Live"), test: ok("acct_Sandbox") }, true)).toEqual({
      accountId: "acct_Live",
      testAccountDiffers: true,
    });
    expect(resolveAccountId(undefined, { live: ok("acct_Same"), test: ok("acct_Same") }, true).testAccountDiffers).toBe(
      false,
    );
  });

  it("keeps a typed id when the Live key is unchanged", () => {
    expect(resolveAccountId("  acct_Typed ", {}, false).accountId).toBe("acct_Typed");
    expect(resolveAccountId("", {}, false).accountId).toBeUndefined();
  });
});
