import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { emptyMemory, isSameStart, loadSessions, owningApp, type Memory, type Session } from "../src/sessions";
import { readTranscript } from "../src/transcript";

const root = mkdtempSync(join(tmpdir(), "live-status-"));
const child = spawn("/bin/sleep", ["300"]);
after(() => {
  child.kill();
  rmSync(root, { recursive: true });
});

let config = "";
let desktop = "";
let count = 0;
const now = Date.UTC(2026, 11, 26, 12);
const minutesAgo = (m: number) => now - m * 60_000;

beforeEach(() => {
  config = join(root, String(++count));
  desktop = join(config, "desktop");
  mkdirSync(join(config, "sessions"), { recursive: true });
  mkdirSync(join(config, "projects/-work-shop"), { recursive: true });
  mkdirSync(join(desktop, "account/org"), { recursive: true });
});

const session = (id: string, fields: object = {}) =>
  writeFileSync(
    join(config, "sessions", `${id}.json`),
    JSON.stringify({ pid: process.pid, sessionId: id, cwd: "/work/shop", name: id, kind: "interactive", entrypoint: "cli", status: "idle", statusUpdatedAt: minutesAgo(5), ...fields }),
  );
const app = (id: string, fields: object = {}) =>
  writeFileSync(join(desktop, "account/org", `${id}.json`), JSON.stringify({ title: `Title ${id}`, ...fields }));
const path = (id: string) => join(config, "projects/-work-shop", `${id}.jsonl`);
const line = (type: string, content: unknown, at = minutesAgo(5)) =>
  JSON.stringify({ type, timestamp: new Date(at).toISOString(), message: { content } }) + "\n";
const say = (text: string, at?: number) => line("assistant", [{ type: "text", text }], at);
const use = (name: string, input: object, id = name) => line("assistant", [{ type: "tool_use", id, name, input }]);
const result = (id: string, content = "ok") => line("user", [{ type: "tool_result", tool_use_id: id, content }]);
const log = (id: string, ...lines: string[]) => writeFileSync(path(id), lines.join(""));

async function load(memory: Memory = emptyMemory(), extra: object = {}): Promise<Session[]> {
  const r = await loadSessions(memory, { configFolder: config, desktopFolder: desktop, watchingDesktop: false, now, ...extra });
  assert.equal(r.kind, "ok");
  return r.kind === "ok" ? r.sessions : [];
}
const only = async (memory?: Memory, extra?: object) => (await load(memory, extra))[0];

test("Claude Code isn't installed", async () => {
  const r = await loadSessions(emptyMemory(), { configFolder: join(root, "none"), desktopFolder: desktop, watchingDesktop: false });
  assert.equal(r.kind, "missing");
});

test("no sessions folder yet", async () => {
  rmSync(join(config, "sessions"), { recursive: true });
  assert.deepEqual(await load(), []);
});

test("damaged and unrelated files are skipped", async () => {
  writeFileSync(join(config, "sessions/a.json"), "{ half");
  writeFileSync(join(config, "sessions/b.json"), "null");
  writeFileSync(join(config, "sessions/c.json"), '{"pid":"x"}');
  session("good");
  assert.deepEqual((await load()).map((s) => s.id), ["good"]);
});

test("a session without a transcript is idle, not finished", async () => {
  session("new");
  assert.equal((await only()).state, "idle");
});

test("a crashed session and a reused process ID disappear", async () => {
  session("gone", { pid: 999_999 });
  session("reused", { pid: child.pid, procStart: "Mon Jan  5 03:07:11 2026", status: "busy" });
  assert.deepEqual(await load(), []);
});

test("start times match in any time zone", () => {
  assert.ok(isSameStart("Sat Dec 26 20:36:00 2026", "Sat Dec 26 20:36:01 2026"));
  assert.ok(isSameStart("Sat Dec 26 21:36:00 2026", "Sat Dec 26 20:36:00 2026"));
  assert.ok(!isSameStart("Sat Dec 26 20:36:00 2026", "Sat Dec 26 20:41:07 2026"));
  assert.ok(isSameStart("in a future format", "Sat Dec 26 20:36:00 2026"));
});

test("scripts, SDK runs, archived and scheduled sessions stay out", async () => {
  session("sdk", { entrypoint: "sdk-ts" });
  session("background", { kind: "background" });
  session("archived", { hostSessionId: "h1" });
  session("scheduled", { hostSessionId: "h2" });
  app("h1", { isArchived: true });
  app("h2", { scheduledTaskId: "daily" });
  assert.deepEqual(await load(), []);
});

test("a question shows its own words", async () => {
  session("q", { status: "waiting", waitingFor: "input" });
  log("q", use("AskUserQuestion", { questions: [{ question: "Which **color**?" }] }));
  const s = await only();
  assert.equal(s.state, "attention");
  assert.equal(s.detail, "Which color?");
});

test("a permission request says what for", async () => {
  session("p", { status: "waiting", waitingFor: "permission prompt" });
  log("p", use("Read", { file_path: "/a/b.ts" }, "1"), result("1"), use("Bash", { command: "rm x", description: "Delete the cache" }, "2"));
  assert.equal((await only()).detail, "Allow? Delete the cache");
});

test("a permission request names nothing when it can't be sure", async () => {
  session("p", { status: "waiting", waitingFor: "permission prompt" });
  log("p", use("Bash", { description: "Delete the cache" }, "1"), use("Read", { file_path: "/a/b.ts" }, "2"));
  assert.equal((await only()).detail, "Needs your permission");
  log("p", use("Agent", { description: "Review" }));
  assert.equal((await only()).detail, "Needs your permission");
});

test("an answered question doesn't stay in the row", async () => {
  session("q", { status: "busy" });
  log("q", use("AskUserQuestion", { questions: [{ question: "Red or blue?" }] }), result("AskUserQuestion"));
  assert.equal((await only()).detail, "Working");
});

test("placeholder replies are ignored, errors are shown", () => {
  const synthetic = (text: string, error: boolean) =>
    JSON.stringify({ type: "assistant", isApiErrorMessage: error, message: { model: "<synthetic>", content: [{ type: "text", text }] } }) + "\n";
  log("s", say("Real"), synthetic("No response requested.", false));
  assert.equal(readTranscript(path("s")).text, "Real");
  log("s", say("Real"), synthetic("API Error: overloaded", true));
  assert.equal(readTranscript(path("s")).text, "API Error: overloaded");
});

test("a plan to review, and waiting for something unknown", async () => {
  session("plan", { status: "waiting", waitingFor: "permission prompt" });
  log("plan", use("ExitPlanMode", { plan: "..." }));
  assert.equal((await only()).detail, "Plan ready for your review");
  session("plan", { status: "waiting" });
  log("plan", say("Hi"));
  assert.equal((await only()).detail, "Waiting for your reply");
});

test("steps from the desktop app, TodoWrite and terminal tasks", async () => {
  session("w", { status: "busy" });
  log("w", use("mcp__ccd_turn__update_plan", { items: [{ content: "Look", status: "in_progress" }, { content: "Fix", status: "pending" }] }), use("mcp__ccd_turn__update_plan", { advance: true }));
  assert.equal((await only()).detail, "2/2  Fix");
  log("w", use("TodoWrite", { todos: [{ content: "Test", activeForm: "Testing", status: "in_progress" }] }));
  assert.equal((await only()).detail, "1/1  Testing");
  log("w", result("a", "Task #1 created successfully: One"), result("b", "Task #2 created successfully: Two"), use("TaskUpdate", { taskId: "1", status: "completed" }), use("TaskUpdate", { taskId: "2", status: "in_progress" }));
  assert.equal((await only()).detail, "2/2  Two");
});

test("work without steps shows the current tool", async () => {
  session("w", { status: "busy" });
  log("w", use("Edit", { file_path: "/a/shop.ts" }));
  assert.equal((await only()).detail, "Edit shop.ts");
});

test("a finished desktop session stays until it was looked at", async () => {
  session("d", { hostSessionId: "h" });
  log("d", say("All done.", minutesAgo(5)));
  app("h", { lastTurnEdgeAt: minutesAgo(5), lastFocusedAt: minutesAgo(9) });
  assert.equal((await only()).state, "ready");
  assert.equal((await only()).title, "Title h");
  app("h", { lastTurnEdgeAt: minutesAgo(5), lastFocusedAt: minutesAgo(1) });
  assert.equal((await only()).state, "idle");
});

test("watching the desktop app counts as seen, also in later runs", async () => {
  session("d", { hostSessionId: "h" });
  log("d", say("Done"));
  app("h", { lastTurnEdgeAt: minutesAgo(5), lastFocusedAt: minutesAgo(9) });
  const memory = emptyMemory();
  assert.equal((await only(memory, { watchingDesktop: true })).state, "idle");
  assert.equal((await only(JSON.parse(JSON.stringify(memory)))).state, "idle");
  app("h", { lastTurnEdgeAt: minutesAgo(2), lastFocusedAt: minutesAgo(9) });
  assert.equal((await only(memory)).state, "ready");
});

test("restarting Claude doesn't bring old work back", async () => {
  session("d", { hostSessionId: "h", statusUpdatedAt: now });
  log("d", say("Done", minutesAgo(3000)));
  app("h", { lastTurnEdgeAt: minutesAgo(3000), lastFocusedAt: minutesAgo(4000) });
  assert.equal((await only()).state, "idle");
});

test("a finished terminal session steps aside after an hour or when marked", async () => {
  session("t");
  log("t", say("Done", minutesAgo(59)));
  const memory = emptyMemory();
  const s = await only(memory);
  assert.equal(s.state, "ready");
  memory.seen.t = s.endedAt;
  assert.equal((await only(memory)).state, "idle");
  log("t", say("Done", minutesAgo(61)));
  assert.equal((await only()).state, "idle");
});

test("an interrupted session isn't reported as finished", async () => {
  session("i");
  log("i", say("Working on it"), line("user", [{ type: "text", text: "[Request interrupted by user]" }]));
  assert.equal((await only()).state, "idle");
});

test("a closing question asks for attention", async () => {
  session("a");
  log("a", use("mcp__ccd_turn__wrap_up", { ask: "Publish it?", recap: "Ready." }), say("Ready."));
  const s = await only();
  assert.equal(s.state, "attention");
  assert.equal(s.detail, "Publish it?");
});

test("the most important come first, newest on top", async () => {
  for (const [id, status, at] of [["w1", "busy", 9], ["w2", "busy", 1], ["n", "waiting", 30], ["i", "idle", 1]] as const)
    session(id, { status, statusUpdatedAt: minutesAgo(at) });
  assert.deepEqual((await load()).map((s) => s.id), ["n", "w2", "w1", "i"]);
});

test("reading continues where it stopped, including half-written lines", () => {
  log("r", say("One"));
  const first = readTranscript(path("r"));
  const next = say("Two");
  appendFileSync(path("r"), next.slice(0, 30));
  const half = readTranscript(path("r"), first);
  assert.equal(half.text, "One");
  appendFileSync(path("r"), next.slice(30));
  assert.equal(readTranscript(path("r"), half).text, "Two");
  log("r", say("3"));
  assert.equal(readTranscript(path("r"), { ...half, offset: 1e6 }).text, "3");
});

test("spaces in the JSON don't matter", () => {
  log("s", JSON.stringify(JSON.parse(say("Hi")), null, 1).replace(/\n/g, "") + "\n");
  assert.equal(readTranscript(path("s")).text, "Hi");
});

test("a long transcript: finds a list that starts before the first window", () => {
  const filler = line("user", [{ type: "tool_result", tool_use_id: "x", content: "é".repeat(500_000) }]);
  log("big", use("mcp__ccd_turn__update_plan", { items: [{ content: "A", status: "in_progress" }, { content: "B", status: "pending" }] }), ...Array(6).fill(filler), use("mcp__ccd_turn__update_plan", { advance: true }));
  const t = readTranscript(path("big"));
  assert.deepEqual(t.plan.map((s) => s.status), ["completed", "in_progress"]);
});

test("finds the terminal or editor a session runs in", () => {
  const ps = `  1  0 /sbin/launchd
 10  1 /Applications/Visual Studio Code.app/Contents/MacOS/Electron
 11 10 /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper
 12 11 /bin/zsh
 13 12 /Users/me/claude.app/Contents/MacOS/claude
 14 13 /Users/me/claude.app/Contents/MacOS/claude
 20  1 tmux
 21 20 claude`;
  assert.equal(owningApp(13, ps), "/Applications/Visual Studio Code.app");
  assert.equal(owningApp(14, ps), "/Applications/Visual Studio Code.app");
  assert.equal(owningApp(21, ps), undefined);
});
