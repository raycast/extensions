import assert from "node:assert/strict";
import test from "node:test";

test("parseCursorUsage uses enterprise overall when plan is absent", async () => {
  const { parseCursorUsage } = await import("./parser.ts");

  const usage = parseCursorUsage(
    {
      billingCycleEnd: "2026-05-01T00:00:00.000Z",
      membershipType: "enterprise",
      individualUsage: { overall: { used: 7384, limit: 10000 } },
      teamUsage: { pooled: { used: 12_725_135, limit: 28_122_000 } },
    },
    { email: "user@example.com", sub: "auth0|user" },
    null,
    "test",
  );

  assert.equal(usage.account, "user@example.com");
  assert.ok(Math.abs(usage.total.usedPercent - 73.84) < 0.0001);
  assert.equal(usage.planUsedUsd, 73.84);
  assert.equal(usage.planLimitUsd, 100);
});

test("parseCursorUsage ignores request counts when the summary has its own meter", async () => {
  const { parseCursorUsage } = await import("./parser.ts");

  const usage = parseCursorUsage(
    {
      membershipType: "enterprise",
      individualUsage: {
        plan: { used: 2500, limit: 10000, autoPercentUsed: 11, apiPercentUsed: 22 },
      },
    },
    null,
    { "gpt-4": { numRequests: 200, numRequestsTotal: 240, maxRequestUsage: 500 } },
    "test",
  );

  assert.equal(usage.total.usedPercent, 25);
  assert.equal(usage.legacyRequests, null);
  assert.equal(usage.auto?.usedPercent, 11);
  assert.equal(usage.api?.usedPercent, 22);
});

test("parseCursorUsage falls back to request counts when the summary has no meter", async () => {
  const { cursorSummaryHasMeter, parseCursorUsage } = await import("./parser.ts");
  const summary = { membershipType: "enterprise", individualUsage: { plan: { autoPercentUsed: 11 } } };

  assert.equal(cursorSummaryHasMeter(summary), false);
  const usage = parseCursorUsage(
    summary,
    null,
    { "gpt-4": { numRequests: 200, numRequestsTotal: 240, maxRequestUsage: 500 } },
    "test",
  );

  assert.equal(usage.total.usedPercent, 48);
  assert.deepEqual(usage.legacyRequests, { used: 240, limit: 500, usedPercent: 48 });
  assert.equal(usage.auto?.usedPercent, 11);
});

test("parseCursorUsage reports a parse error instead of 0% when no total is reported", async () => {
  const { cursorSummaryHasMeter, parseCursorUsage } = await import("./parser.ts");

  for (const summary of [
    {},
    { membershipType: "pro", individualUsage: { plan: { used: 500 } } },
    { individualUsage: { plan: { used: 500, limit: 0 } } },
    // One pool's percent is not the plan's total.
    { individualUsage: { plan: { apiPercentUsed: 40 } } },
    { individualUsage: { plan: { autoPercentUsed: 40 } } },
    // Two zero pools on a plan that has spent are not a reading.
    { individualUsage: { plan: { used: 500, autoPercentUsed: 0, apiPercentUsed: 0 } } },
    { individualUsage: { overall: { enabled: false, used: 10, limit: 100 } } },
  ]) {
    assert.equal(cursorSummaryHasMeter(summary), false, JSON.stringify(summary));
    assert.throws(() => parseCursorUsage(summary, null, null, "test"), /didn't report a usage total/);
    assert.throws(
      () => parseCursorUsage(summary, null, { "gpt-4": { numRequests: 5, maxRequestUsage: 0 } }, "test"),
      /didn't report a usage total/,
    );
  }
});

test("parseCursorUsage reads the fuller of two pools as the total when Cursor reports no total", async () => {
  const { cursorSummaryHasMeter, parseCursorUsage } = await import("./parser.ts");
  const summary = { individualUsage: { plan: { autoPercentUsed: 12, apiPercentUsed: 34 } } };

  assert.equal(cursorSummaryHasMeter(summary), true);
  const usage = parseCursorUsage(summary, null, null, "test");
  assert.equal(usage.total.usedPercent, 34);
  assert.equal(usage.auto?.usedPercent, 12);
  assert.equal(usage.api?.usedPercent, 34);
});

test("parseCursorUsage skips on-demand buckets Cursor turned off", async () => {
  const { parseCursorUsage } = await import("./parser.ts");
  const plan = { totalPercentUsed: 10 };

  const teamOnly = parseCursorUsage(
    {
      individualUsage: { plan, onDemand: { enabled: false, used: 4471, limit: 5000 } },
      teamUsage: { onDemand: { enabled: true, used: 1_311_125, limit: 2_000_000 } },
    },
    null,
    null,
    "test",
  );
  assert.deepEqual(teamOnly.onDemand, { usedUsd: 13111.25, limitUsd: 20000, personalUsedUsd: null, resetsAt: null });

  const none = parseCursorUsage(
    {
      individualUsage: { plan, onDemand: { enabled: false, used: 4471, limit: null } },
      teamUsage: { onDemand: { enabled: false, used: 100, limit: 2_000_000 } },
    },
    null,
    null,
    "test",
  );
  assert.equal(none.onDemand, null);
});

test("parseCursorUsage prefers raw plan total over averaging split percentages", async () => {
  const { parseCursorUsage } = await import("./parser.ts");

  const usage = parseCursorUsage(
    {
      membershipType: "pro",
      individualUsage: {
        plan: { used: 1800, limit: 10000, autoPercentUsed: 10, apiPercentUsed: 50 },
      },
    },
    null,
    null,
    "test",
  );

  assert.equal(usage.total.usedPercent, 18);
  assert.equal(usage.auto?.usedPercent, 10);
  assert.equal(usage.api?.usedPercent, 50);
});

test("parseCursorUsage surfaces team on-demand pool and personal rider", async () => {
  const { parseCursorUsage } = await import("./parser.ts");

  const summary = {
    membershipType: "enterprise",
    individualUsage: { onDemand: { used: 4471, limit: null } },
    teamUsage: { onDemand: { used: 1_311_125, limit: 2_000_000 } },
  };
  // On-demand spend is not the plan's total: without request counts there is nothing to show as one.
  assert.throws(() => parseCursorUsage(summary, null, null, "test"), /didn't report a usage total/);
  const usage = parseCursorUsage(summary, null, { "gpt-4": { numRequests: 10, maxRequestUsage: 500 } }, "test");

  assert.equal(usage.onDemand?.usedUsd, 13111.25);
  assert.equal(usage.onDemand?.limitUsd, 20000);
  assert.equal(usage.onDemand?.personalUsedUsd, 44.71);
});

test("missing spend cannot imply a full allowance and placeholder pools stay hidden", async () => {
  const { parseCursorUsage, cursorSummaryHasMeter } = await import("./parser.ts");
  const plan = { limit: 100, autoPercentUsed: 0, apiPercentUsed: 0 };
  assert.equal(cursorSummaryHasMeter({ individualUsage: { plan } }), false);
  const usage = parseCursorUsage(
    { individualUsage: { plan, overall: { used: 80, limit: 100 } } },
    null,
    null,
    "fixture",
  );
  assert.equal(usage.total.percentageRemaining, 20);
  assert.equal(usage.planUsedUsd, 0.8);
  assert.equal(usage.auto, null);
  assert.equal(usage.api, null);
});
