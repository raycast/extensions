import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks, createRequire } from "node:module";

// Reset dates are shown in the user's local time; pin the zone so the expected day is stable.
process.env.TZ = "UTC";

// Exercise the real command, tool and API request code with only the launcher and network mocked.
const fixture = new URL("./fixtures/raycast.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api" || specifier === "@raycast/utils") {
      return { url: fixture, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const load = createRequire(import.meta.url);
const { state } = load("./fixtures/raycast.cjs");
const { default: writeInMyVoice } = load("../tools/write-in-my-voice.ts");
const { runOnSelection } = load("../utils/selection-action.ts");
const { api } = load("../api.ts");
const { UsageLimitError, usageLimitFromResponse, failureToast } = load("../utils/usage-limit.ts");

function draftLimit(plan: string, used: number, limit: number) {
  return {
    error: "Monthly draft limit exceeded",
    code: "monthly_draft_limit_exceeded",
    details: { current_usage: used, requested: 1, monthly_limit: limit, plan, period_end: "2027-01-12T08:30:00Z" },
    upgrade_url: "https://not-toneclone.example/billing",
  };
}

const requests: string[] = [];
let queryResponse: { status: number; body: unknown };

beforeEach((t) => {
  state.preferences = { apiKey: "tc_test", defaultPersona: "", selectionOutput: "paste" };
  state.selected = "Please explore this before Friday.";
  for (const list of [
    state.pasted,
    state.copied,
    state.hud,
    state.errors,
    state.failures,
    state.toasts,
    state.opened,
  ]) {
    list.length = 0;
  }
  requests.length = 0;
  queryResponse = { status: 429, body: draftLimit("free", 15, 15) };
  t.mock.method(globalThis, "fetch", async (url: unknown) => {
    const path = new URL(String(url)).pathname;
    requests.push(path);
    if (path.startsWith("/query")) return new Response(JSON.stringify(queryResponse.body), queryResponse);
    return new Response(JSON.stringify(path.includes("builtin") ? [] : [{ personaId: "p-work", name: "Work" }]));
  });
});

test("a Free account at its limit is told its usage, the reset day and where to upgrade", () => {
  const error = usageLimitFromResponse(429, draftLimit("free", 15, 15));
  assert.ok(error instanceof UsageLimitError);
  assert.equal(
    error.message,
    "You've used all 15 drafts on the Free plan this month. Upgrade at app.toneclone.ai/billing, or wait until Jan 12.",
  );
  // The link is fixed in the extension; a URL in the response is ignored.
  assert.deepEqual(error.action, { title: "Upgrade Plan", url: "https://app.toneclone.ai/billing" });
});

test("Pro has no higher plan, so it gets the reset day and support instead of an upgrade", () => {
  const error = usageLimitFromResponse(429, draftLimit("pro", 2003, 2000));
  assert.equal(
    error.message,
    "You've used all 2,000 drafts on the Pro plan this month. They reset on Jan 12. Need more sooner? Email support@toneclone.ai.",
  );
  assert.deepEqual(error.action, { title: "Email Support", url: "mailto:support@toneclone.ai" });
  assert.equal(error.message.includes("billing"), false);
});

test("an unrecognized plan is pointed at its plan page without promising an upgrade", () => {
  const error = usageLimitFromResponse(429, draftLimit("team", 500, 500));
  assert.equal(
    error.message,
    "You've used all 500 drafts this month. They reset on Jan 12. Check your plan at app.toneclone.ai/billing.",
  );
  assert.equal(error.action.title, "View Plan");
});

test("servers that send only the error text are still recognized", () => {
  const error = usageLimitFromResponse(429, { error: "Monthly draft limit exceeded" });
  assert.equal(error.message, "You've reached your monthly draft limit. Check your plan at app.toneclone.ai/billing.");
});

test("throttling and other rejections are not treated as a spent allowance", () => {
  assert.equal(
    usageLimitFromResponse(429, { error: "Rate limit exceeded. Please retry later.", retryAfter: 12 }),
    undefined,
  );
  assert.equal(
    usageLimitFromResponse(429, { error: "Too many recipe suggestions. Please try again later." }),
    undefined,
  );
  assert.equal(usageLimitFromResponse(402, draftLimit("free", 15, 15)), undefined);
  assert.equal(usageLimitFromResponse(429, null), undefined);
});

test("Rewrite Selection at the limit shows the limit and an upgrade action, and changes nothing", async () => {
  await runOnSelection("rewrite");

  assert.equal(state.failures.length, 1);
  assert.equal(state.failures[0].title, "Monthly draft limit reached");
  assert.match(state.failures[0].message, /used all 15 drafts on the Free plan/);
  assert.equal(state.failures[0].primaryAction.title, "Upgrade Plan");
  await state.failures[0].primaryAction.onAction();
  assert.deepEqual(state.opened, ["https://app.toneclone.ai/billing"]);
  assert.deepEqual(state.pasted, []);
  assert.deepEqual(state.copied, []);
  // One attempt only: a spent allowance is not retried.
  assert.deepEqual(
    requests.filter((path) => path === "/query"),
    ["/query"],
  );
});

test("Rewrite Selection keeps its normal failure for a temporary rate limit", async () => {
  queryResponse = { status: 429, body: { error: "Rate limit exceeded. Please retry later.", retryAfter: 12 } };
  await runOnSelection("rewrite");

  assert.deepEqual(state.failures, [{ title: "Rewrite failed" }]);
  assert.deepEqual(state.errors, ["Rate limit exceeded. Please retry later."]);
});

test("the Write in My Voice AI tool reports the limit with what to do next", async () => {
  await assert.rejects(writeInMyVoice({ prompt: "A short reply" }), (error: Error) => {
    assert.ok(error instanceof UsageLimitError);
    assert.match(
      error.message,
      /used all 15 drafts on the Free plan this month\. Upgrade at app\.toneclone\.ai\/billing/,
    );
    return true;
  });
});

test("Write with ToneClone shows the limit toast for a spent allowance and the usual one otherwise", async () => {
  const limit = await api.generateText({ personaId: "p-work", prompt: "Hi" }).catch((error: unknown) => error);
  const toast = failureToast(limit, "Generation Failed");
  assert.equal(toast.style, "failure");
  assert.equal(toast.title, "Monthly draft limit reached");
  assert.match(toast.message, /Upgrade at app\.toneclone\.ai\/billing, or wait until Jan 12\./);
  assert.equal(toast.primaryAction.title, "Upgrade Plan");

  assert.deepEqual(failureToast(new Error("Access denied"), "Generation Failed"), {
    style: "failure",
    title: "Generation Failed",
    message: "Access denied",
  });
  assert.equal(failureToast("boom", "Generation Failed", "Please try again").message, "Please try again");
});
