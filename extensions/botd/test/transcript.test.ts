import assert from "node:assert/strict";
import { test } from "node:test";
import type { ThreadRecord } from "../src/protocol/types.ts";
import { applyDelta, applyRecord, replyOf, toMarkdown, turnIsOver, type Transcript, type ThreadEvent } from "../src/transcript.ts";

const T = "01a285b0-2e1c-75da-ab0a-e6ee21cae277";
const TURN = "01a285b0-2e1e-7149-a0a1-f1ce826d1221";
let version = 0;
const rec = (event: ThreadEvent): ThreadRecord => ({ version: ++version, command: "c", recorded_at: 1_000 + version, event });
const fold = (events: ThreadEvent[]) =>
  events.reduce<Transcript>((t, e) => applyRecord(t, rec(e)), { id: T, thread: null, version: 0, live: {} });

const model = { model: "default" };
const created: ThreadEvent = { type: "thread_created", project: "p", title: "Fix tests", provider: "claude", model, permission_mode: "auto" };
const queued: ThreadEvent = { type: "turn_queued", turn: TURN, item: "u1", message: { text: "run the tests" } };

test("a turn folds from queued to settled with its reply", () => {
  version = 0;
  const t = fold([
    created,
    queued,
    { type: "turn_starting", turn: TURN, provider: "claude", model, permission_mode: "auto" },
    { type: "turn_running", turn: TURN },
    { type: "item_recorded", turn: TURN, item: "c1", content: { kind: "command", command: "npm test" }, outcome: { status: "completed", result: { kind: "command", output: "ok", exit_code: 0 } } },
    { type: "item_recorded", turn: TURN, item: "a1", content: { kind: "assistant_message", text: "All 12 tests pass." }, outcome: { status: "completed" } },
    { type: "turn_finishing", turn: TURN, outcome: { kind: "completed" } },
    { type: "turn_settled", turn: TURN, checkpoint: { kind: "not_captured" } },
  ]);
  const turn = t.thread!.turns[0];
  assert.equal(turn.state.phase, "settled");
  assert.ok(turnIsOver(turn));
  assert.equal(replyOf(t, TURN), "All 12 tests pass.");
  assert.equal(
    toMarkdown(t),
    "# Fix tests\n\n**You:** run the tests\n\n`$ npm test`\n\nAll 12 tests pass.",
  );
});

test("streaming text shows until the item settles, then the settled text replaces it", () => {
  version = 0;
  let t = fold([created, queued, { type: "turn_running", turn: TURN }]);
  t = applyRecord(t, rec({ type: "item_recorded", turn: TURN, item: "a1", content: { kind: "assistant_message", text: "" } }));
  t = applyDelta(t, { thread: T, turn: TURN, item: "a1", channel: "assistant_text", text: "Hel" });
  t = applyDelta(t, { thread: T, turn: TURN, item: "a1", channel: "assistant_text", text: "lo" });
  assert.equal(replyOf(t, TURN), "Hello");
  assert.match(toMarkdown(t), /Hello\n\n_Working…_$/);
  t = applyRecord(t, rec({ type: "item_closed", turn: TURN, item: "a1", outcome: { status: "completed" } }));
  assert.deepEqual(t.live, {});
});

test("an open approval shows as waiting, and leaves once answered", () => {
  version = 0;
  let t = fold([
    created,
    queued,
    { type: "turn_running", turn: TURN },
    { type: "request_opened", turn: TURN, request: "r1", details: { kind: "approval", action: "command", summary: "Run rm -rf build", options: [{ id: "allow", label: "Allow" }] } },
  ]);
  assert.match(toMarkdown(t), /Waiting for approval:\*\* Run rm -rf build/);
  t = applyRecord(t, rec({ type: "request_resolved", turn: TURN, request: "r1", resolution: { kind: "answered", answer: { kind: "choose", option: "allow" } } }));
  assert.doesNotMatch(toMarkdown(t), /Waiting/);
});

test("an event already folded is skipped, and an unreadable one still takes its version", () => {
  version = 0;
  const t = fold([created]);
  assert.equal(applyRecord(t, { version: 1, command: "c", recorded_at: 0, event: queued }), t);
  const skipped = applyRecord(t, { version: 2, command: "c", recorded_at: 0 });
  assert.equal(skipped.version, 2);
  assert.deepEqual(skipped.thread, t.thread);
});

test("a failed turn says why", () => {
  version = 0;
  const t = fold([
    created,
    queued,
    { type: "turn_finishing", turn: TURN, outcome: { kind: "failed", message: "the provider instance is not signed in" } },
    { type: "turn_settled", turn: TURN, checkpoint: { kind: "not_captured" } },
  ]);
  assert.match(toMarkdown(t), /_Failed: the provider instance is not signed in_$/);
});

test("text that streams before its item is recorded still shows, under its turn", () => {
  version = 0;
  let t = fold([created, queued, { type: "turn_running", turn: TURN }]);
  t = applyDelta(t, { thread: T, turn: TURN, item: "a1", channel: "assistant_text", text: "Hello wor" });
  assert.equal(replyOf(t, TURN), "Hello wor");
  assert.match(toMarkdown(t), /\*\*You:\*\* run the tests\n\nHello wor\n\n_Working…_$/);
  t = applyRecord(t, rec({ type: "item_recorded", turn: TURN, item: "a1", content: { kind: "assistant_message", text: "Hello world" }, outcome: { status: "completed" } }));
  assert.equal(replyOf(t, TURN), "Hello world");
  assert.deepEqual(t.live, {});
});
