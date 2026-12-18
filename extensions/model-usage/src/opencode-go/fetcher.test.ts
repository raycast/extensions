import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dropPlaceholderRollingReset,
  fetchOpencodegoUsage,
  isEntitlementError,
  parseOpencodegoUsageResponse,
} from "./fetcher.ts";

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

describe("parseOpencodegoUsageResponse", () => {
  it("parses a valid usage payload", () => {
    const { usage, error } = parseOpencodegoUsageResponse({
      usage: {
        rolling: { status: "ok", percent: 15, resetsAt: "2026-09-07T06:54:09.396Z" },
        weekly: { status: "ok", percent: 25, resetsAt: "2026-09-14T00:00:00.396Z" },
        monthly: { status: "ok", percent: 50, resetsAt: "2026-10-03T03:17:02.396Z" },
      },
    });

    assert.equal(error, null);
    assert.ok(usage);
    assert.equal(usage.rolling.percent, 15);
    assert.equal(usage.weekly.percent, 25);
    assert.equal(usage.monthly.percent, 50);
    assert.equal(usage.rolling.resetsAt, "2026-09-07T06:54:09.396Z");
  });

  it("accepts null and missing resetsAt values", () => {
    const { usage, error } = parseOpencodegoUsageResponse({
      usage: {
        rolling: { status: "ok", percent: 15, resetsAt: null },
        weekly: { status: "ok", percent: 25 },
        monthly: { status: "ok", percent: 50, resetsAt: "2026-10-03T03:17:02.396Z" },
      },
    });

    assert.equal(error, null);
    assert.ok(usage);
    assert.equal(usage.rolling.resetsAt, null);
    assert.equal(usage.weekly.resetsAt, null);
    assert.equal(usage.monthly.resetsAt, "2026-10-03T03:17:02.396Z");
  });

  it("returns a parse error for non-finite percent values", () => {
    const { usage, error } = parseOpencodegoUsageResponse({
      usage: {
        rolling: { status: "ok", percent: Number.NaN, resetsAt: null },
        weekly: { status: "ok", percent: 25, resetsAt: null },
        monthly: { status: "ok", percent: 50, resetsAt: null },
      },
    });
    assert.equal(usage, null);
    assert.equal(error?.type, "parse_error");
    assert.match(error?.message ?? "", /rolling/);
  });

  it("clamps out-of-range percent values", () => {
    const { usage, error } = parseOpencodegoUsageResponse({
      usage: {
        rolling: { status: "ok", percent: -10, resetsAt: null },
        weekly: { status: "ok", percent: 150, resetsAt: null },
        monthly: { status: "ok", percent: 50, resetsAt: null },
      },
    });

    assert.equal(error, null);
    assert.ok(usage);
    assert.equal(usage.rolling.percent, 0);
    assert.equal(usage.weekly.percent, 100);
    assert.equal(usage.monthly.percent, 50);
  });

  it("returns a parse error when the usage container is missing", () => {
    const { usage, error } = parseOpencodegoUsageResponse({});
    assert.equal(usage, null);
    assert.equal(error?.type, "parse_error");
  });

  it("returns a parse error when a window is invalid", () => {
    const { usage, error } = parseOpencodegoUsageResponse({
      usage: {
        rolling: { status: "ok", percent: 15, resetsAt: "2026-09-07T06:54:09.396Z" },
        weekly: { status: "ok", resetsAt: "2026-09-14T00:00:00.396Z" },
        monthly: { status: "ok", percent: 50, resetsAt: "2026-10-03T03:17:02.396Z" },
      },
    });
    assert.equal(usage, null);
    assert.equal(error?.type, "parse_error");
    assert.match(error?.message ?? "", /weekly/);
  });

  it("returns a parse error for non-object payloads", () => {
    const { usage, error } = parseOpencodegoUsageResponse("nope");
    assert.equal(usage, null);
    assert.equal(error?.type, "parse_error");
  });
});

describe("dropPlaceholderRollingReset", () => {
  const capturedAt = Date.parse("2026-12-17T10:00:00Z");
  const at = (offsetMs: number): string => new Date(capturedAt + offsetMs).toISOString();

  it("drops the reset of an unused window that sits one window from the reading", () => {
    assert.equal(dropPlaceholderRollingReset({ percent: 0, resetsAt: at(FIVE_HOURS_MS) }, capturedAt).resetsAt, null);
    assert.equal(
      dropPlaceholderRollingReset({ percent: 0, resetsAt: at(FIVE_HOURS_MS + 59_000) }, capturedAt).resetsAt,
      null,
    );
    assert.equal(
      dropPlaceholderRollingReset({ percent: 0, resetsAt: at(FIVE_HOURS_MS - 60_000) }, capturedAt).resetsAt,
      null,
    );
  });

  it("keeps a reset more than a minute off the full window", () => {
    const resetsAt = at(FIVE_HOURS_MS - 61_000);
    assert.equal(dropPlaceholderRollingReset({ percent: 0, resetsAt }, capturedAt).resetsAt, resetsAt);
  });

  it("keeps the reset of a window with usage", () => {
    const resetsAt = at(FIVE_HOURS_MS);
    assert.equal(dropPlaceholderRollingReset({ percent: 1, resetsAt }, capturedAt).resetsAt, resetsAt);
  });

  it("leaves a missing or unreadable reset alone", () => {
    assert.equal(dropPlaceholderRollingReset({ percent: 0, resetsAt: null }, capturedAt).resetsAt, null);
    assert.equal(dropPlaceholderRollingReset({ percent: 0, resetsAt: "soon" }, capturedAt).resetsAt, "soon");
  });
});

describe("parseOpencodegoUsageResponse with a capture time", () => {
  it("drops only the rolling window's placeholder reset", () => {
    const capturedAt = Date.parse("2026-12-17T10:00:00Z");
    const placeholder = new Date(capturedAt + FIVE_HOURS_MS).toISOString();
    const { usage } = parseOpencodegoUsageResponse(
      {
        usage: {
          rolling: { percent: 0, resetsAt: placeholder },
          weekly: { percent: 0, resetsAt: placeholder },
          monthly: { percent: 0, resetsAt: placeholder },
        },
      },
      capturedAt,
    );

    assert.equal(usage?.rolling.resetsAt, null);
    assert.equal(usage?.weekly.resetsAt, placeholder);
    assert.equal(usage?.monthly.resetsAt, placeholder);
  });
});

describe("isEntitlementError", () => {
  it("recognises only an EntitlementError body", () => {
    assert.equal(isEntitlementError({ error: { type: "EntitlementError", message: "No Go" } }), true);
    assert.equal(isEntitlementError({ error: { type: "AuthError" } }), false);
    assert.equal(isEntitlementError({ error: "EntitlementError" }), false);
    assert.equal(isEntitlementError(undefined), false);
  });
});

describe("fetchOpencodegoUsage", () => {
  it("reports no subscription for a 403 EntitlementError", async (t) => {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ error: { type: "EntitlementError", message: "No subscription" } }, { status: 403 }),
    );

    const { usage, error } = await fetchOpencodegoUsage("key");

    assert.equal(usage, null);
    assert.equal(error?.type, "forbidden");
  });

  it("reports any other 403 as a rejected key", async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ error: { type: "AuthError" } }, { status: 403 }));

    const { error } = await fetchOpencodegoUsage("key");

    assert.equal(error?.type, "unauthorized");
    assert.equal(error?.message, "OpenCode Go rejected the API key. Update it in extension settings.");
  });

  it("measures the placeholder reset from the server's Date header", async (t) => {
    const serverNow = Date.parse("2026-01-01T00:00:00Z");
    const placeholder = new Date(serverNow + FIVE_HOURS_MS).toISOString();
    const body = {
      usage: {
        rolling: { percent: 0, resetsAt: placeholder },
        weekly: { percent: 10, resetsAt: "2026-01-05T00:00:00Z" },
        monthly: { percent: 10, resetsAt: "2026-02-01T00:00:00Z" },
      },
    };
    t.mock.method(globalThis, "fetch", async () =>
      Response.json(body, { headers: { date: new Date(serverNow).toUTCString() } }),
    );

    const { usage, error } = await fetchOpencodegoUsage("key");

    assert.equal(error, null);
    assert.equal(usage?.rolling.resetsAt, null);
    assert.equal(usage?.weekly.resetsAt, "2026-01-05T00:00:00Z");
  });
});
