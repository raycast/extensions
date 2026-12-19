import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { performQuickMessage } from "../src/lib/quick-message-flow";
import { sentMessageHud } from "../src/lib/messages";
import { fakeClient, memoryStore } from "./helpers";

const agents = [
  { id: "agent-zoe", name: "Zoe", routines: [] },
  { id: "agent-ada", name: "Ada", routines: [] },
];

async function run(options: Parameters<typeof fakeClient>[0] & { message?: string; defaultAgent?: string }) {
  const client = fakeClient(options);
  const store = memoryStore();
  const result = await performQuickMessage({
    message: options.message ?? "Ship the note",
    defaultAgent: options.defaultAgent,
    client,
    store,
    createClientMessageId: () => "raycast-message-1",
    now: () => "2026-12-18T16:00:00.000Z",
  });
  return { result, client, store };
}

describe("performQuickMessage", () => {
  it("sends to the preference, then the first agent, and uses the agent's name in the HUD", async () => {
    const preferred = await run({ agents, defaultAgent: "ada" });
    assert.deepEqual(preferred.result, { ok: true, agentName: "Ada", tracked: true });
    assert.equal(sentMessageHud("Ada"), "Message sent to Ada");
    assert.equal(preferred.client.posts[0].agentId, "agent-ada");
    assert.equal(preferred.client.posts[0].clientMessageId, "raycast-message-1");

    const first = await run({ agents });
    assert.equal(first.result.ok && first.result.agentName, "Zoe");
    assert.equal(first.client.posts[0].agentId, "agent-zoe");
  });

  it("sends nothing when the message is blank", async () => {
    const blank = await run({ agents, message: "   ", defaultAgent: "Ada" });
    assert.deepEqual(blank.result, { ok: false, issue: "empty-message" });
    assert.equal(blank.client.posts.length, 0);

    const empty = await run({ agents, message: "", defaultAgent: "Zoe" });
    assert.deepEqual(empty.result, { ok: false, issue: "empty-message" });
    assert.equal(empty.client.posts.length, 0);
  });

  it("records the message locally without the token", async () => {
    const { store } = await run({ agents, defaultAgent: "Ada" });
    const snapshot = store.snapshot() ?? "";
    assert.equal(snapshot.includes("Ship the note"), true);
    assert.equal(snapshot.includes("delivery-1"), true);
    assert.equal(snapshot.includes("token"), false);
    assert.equal(snapshot.includes("local-test-token-value"), false);
  });

  it("does not send when the default agent is unknown or nobody is authorized", async () => {
    const missing = await run({ agents, defaultAgent: "Rex" });
    assert.deepEqual(missing.result, { ok: false, issue: "agent-not-found" });
    assert.equal(missing.client.posts.length, 0);
    assert.equal(missing.store.snapshot(), undefined);

    const none = await run({ agents: [], defaultAgent: "Ada" });
    assert.deepEqual(none.result, { ok: false, issue: "no-authorized-agent" });
    assert.equal(none.client.posts.length, 0);
  });

  it("does not record history for a 429 or a 413", async () => {
    for (const issue of ["rate-limited", "payload-too-large"] as const) {
      const { result, store, client } = await run({ agents, sendIssue: issue });
      assert.deepEqual(result, { ok: false, issue });
      assert.equal(client.posts.length, 1);
      assert.equal(store.snapshot(), undefined);
    }
  });

  it("does not send when OpenBot is unavailable", async () => {
    const { result, client } = await run({ listIssue: "not-installed" });
    assert.deepEqual(result, { ok: false, issue: "not-installed" });
    assert.equal(client.posts.length, 0);

    const offline = await run({ listIssue: "automation-unavailable" });
    assert.deepEqual(offline.result, { ok: false, issue: "automation-unavailable" });
    assert.equal(offline.client.posts.length, 0);
  });
});
