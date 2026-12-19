import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatSectionSubtitle, COPY, describeIssue, sentMessageHud } from "../src/lib/messages";
import { renderPending } from "../src/lib/markdown";
import { needsYou } from "../src/lib/parsers";
import { pollDelivery } from "../src/lib/poll-delivery";
import { routineSubtitle } from "../src/lib/routines";
import type { Agent, Delivery, PendingSnapshot } from "../src/lib/types";

describe("visible copy", () => {
  it("uses the spec strings for the main failures and the success HUD", () => {
    assert.equal(describeIssue("not-installed").title, COPY.notInstalled);
    assert.equal(describeIssue("not-installed").readmeAction, false);
    assert.equal(describeIssue("automation-unavailable").title, COPY.automationOff);
    assert.equal(describeIssue("automation-unavailable").readmeAction, true);
    assert.equal(describeIssue("connection-failed").title, COPY.automationOff);
    assert.equal(describeIssue("connection-failed").markdown.includes("1. Open OpenBot."), true);
    assert.equal(describeIssue("agent-not-found").title, COPY.agentNotFound);
    assert.equal(describeIssue("payload-too-large").title, COPY.messageTooLong);
    assert.equal(describeIssue("rate-limited").message.includes("30"), true);
    assert.equal(describeIssue("no-authorized-agent").title, "No agent allows Local scripts");
    assert.equal(sentMessageHud("Ada"), "Message sent to Ada");
    assert.equal(COPY.needsYou, "Needs You");
  });

  it("says Enter sends a drafted chat message", () => {
    assert.equal(chatSectionSubtitle({ agentCount: 2, draft: "" }), "2 agents");
    assert.equal(chatSectionSubtitle({ agentCount: 1, draft: "   " }), "1 agent");
    assert.equal(chatSectionSubtitle({ agentCount: 2, draft: "  Ship the notes  " }), 'Enter sends "Ship the notes"');
    assert.equal(chatSectionSubtitle({ agentCount: 1, draft: "Ship\nthe notes" }), 'Enter sends "Ship the notes"');

    const subtitle = chatSectionSubtitle({ agentCount: 3, draft: "word ".repeat(40) });
    assert.match(subtitle, /^Enter sends "/);
    assert.equal(subtitle.endsWith('…"'), true);
    assert.equal(subtitle.includes("word ".repeat(40).trim()), false);
  });
});

describe("routines and pending requests", () => {
  const agent: Agent = {
    id: "agent-ada",
    name: "Ada",
    routines: [
      { id: "1", name: "Wake", active: true },
      { id: "2", name: "Standup", active: true },
      { id: "3", name: "Pause", active: false },
    ],
  };

  it("counts active routines", () => {
    assert.equal(routineSubtitle(agent), "2 active routines");
    assert.equal(routineSubtitle({ ...agent, routines: [] }), "No routines");
    assert.equal(
      routineSubtitle({ ...agent, routines: [{ id: "3", name: "Pause", active: false }] }),
      "No active routines"
    );
  });

  it("marks an agent that is waiting for a person", () => {
    const empty: PendingSnapshot = { prompts: [], approvals: [], browserTakeovers: [] };
    assert.equal(needsYou(empty), false);
    const waiting: PendingSnapshot = {
      prompts: [{ requestId: "prompt-1", requiresOpenBot: true, questions: [] }],
      approvals: [],
      browserTakeovers: [],
    };
    assert.equal(needsYou(waiting), true);
    assert.equal(renderPending("Ada", waiting).includes("Finish this request in OpenBot."), true);
    assert.equal(renderPending("Ada *", empty).includes("Ada \\*"), true);
  });
});

describe("pollDelivery", () => {
  it("stops when the delivery completes and keeps the same client message behavior of one series", async () => {
    const statuses: Delivery["status"][] = ["queued", "running", "completed"];
    let calls = 0;
    let sleeps = 0;
    const result = await pollDelivery({
      fetchDelivery: async () => {
        const status = statuses[calls];
        calls += 1;
        return {
          ok: true,
          value: { id: "delivery-1", status, error: null, answer: status === "completed" ? "Done" : null },
        };
      },
      sleep: async () => {
        sleeps += 1;
      },
      intervalMs: 1,
      maxAttempts: 5,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.timedOut, false);
      assert.equal(result.delivery.answer, "Done");
    }
    assert.equal(calls, 3);
    assert.equal(sleeps, 2);
  });

  it("reports a timeout while the delivery is still running", async () => {
    const result = await pollDelivery({
      fetchDelivery: async () => ({
        ok: true,
        value: { id: "delivery-1", status: "running", error: null, answer: null },
      }),
      sleep: async () => undefined,
      intervalMs: 1,
      maxAttempts: 2,
    });
    assert.equal(result.ok && result.timedOut, true);
  });

  it("returns a 429 from the delivery route", async () => {
    const result = await pollDelivery({
      fetchDelivery: async () => ({ ok: false, issue: "rate-limited" }),
      sleep: async () => undefined,
      intervalMs: 1,
      maxAttempts: 3,
    });
    assert.deepEqual(result, { ok: false, issue: "rate-limited" });
  });
});
