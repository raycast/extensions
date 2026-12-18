import assert from "node:assert/strict";
import test from "node:test";

import { resolveCopilotToken } from "./auth.ts";
import { fetchCopilotUsage, parseCopilotResponse } from "./fetcher.ts";

test("Copilot ignores absent premium entitlement and displays chat and completions", () => {
  const { usage } = parseCopilotResponse({
    login: "octo",
    copilot_plan: "individual",
    quota_reset_date: "2027-01-01",
    quota_snapshots: {
      premium_interactions: { has_quota: false, percent_remaining: 0, entitlement: 0, credits_used: 0 },
      chat: { percent_remaining: 100 },
      completions: { remaining: 0, entitlement: 2000 },
    },
  });
  assert.equal(usage?.account, "octo");
  assert.equal(usage?.plan, "Individual");
  assert.deepEqual(usage?.windows, [
    { label: "Chat", remaining: 100, resetsAt: "2027-01-01" },
    { label: "Completions", remaining: 0, resetsAt: "2027-01-01" },
  ]);
  assert.deepEqual(usage?.extras, []);
});

test("Copilot preserves premium balance, unlimited chat and reported credit spending", () => {
  const { usage } = parseCopilotResponse({
    quota_snapshots: {
      premium_interactions: { remaining: "24", entitlement: "300", credits_used: 276 },
      chat: { unlimited: true, percent_remaining: 0 },
    },
  });
  assert.equal(usage?.windows[0].remaining, 8);
  assert.equal(usage?.windows[1].note, "Unlimited");
  assert.deepEqual(usage?.extras, [
    { label: "Credits Used", value: "276" },
    { label: "Credit Balance", value: "24 / 300" },
  ]);
});

test("Copilot legacy completion counts stay distinct from AI credits", () => {
  const { usage } = parseCopilotResponse({
    monthly_quotas: { completions: 300, chat: 100 },
    limited_user_quotas: { completions: 75, chat: 50 },
  });
  assert.deepEqual(
    usage?.windows.map((w) => [w.label, w.remaining]),
    [
      ["Chat", 50],
      ["Completions", 25],
    ],
  );
});

test("Copilot handles invalid responses and missing credentials", async () => {
  assert.equal(parseCopilotResponse({ quota_snapshots: {} }).error?.type, "parse_error");
  assert.equal((await fetchCopilotUsage("")).error?.type, "not_configured");
  assert.equal(await resolveCopilotToken(" manual "), "manual");
});
