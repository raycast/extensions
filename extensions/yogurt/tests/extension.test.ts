import assert from "node:assert/strict";
import { test, after, mock } from "node:test";
import { readFile, rm, stat } from "node:fs/promises";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createCaller, callYogurt } from "../src/lib/mcp";
import {
  api,
  meetingsApi,
  meetingMarkdown,
  answerMarkdown,
} from "../src/lib/meetings";
import { states, errorMessage, refusal } from "../src/lib/errors";
import { saveMarkdown } from "../src/lib/export";
import searchTool from "../src/tools/search";
import meetingTool from "../src/tools/get-meeting";
import transcriptTool from "../src/tools/get-transcript";
import askTool from "../src/tools/ask";
import listTool from "../src/tools/list-meetings";
import upcomingTool from "../src/tools/upcoming-meetings";
import startTool, {
  confirmation as startConfirmation,
} from "../src/tools/start-recording";
import stopTool, {
  confirmation as stopConfirmation,
} from "../src/tools/stop-recording";

process.env.NODE_ENV = "test";
const stub = resolve("tests/stub-mcp.mjs");
const directory = mkdtempSync(join(tmpdir(), "yogurt-raycast-tests-"));
let sequence = 0;
const logs: string[] = [];
function fixture(
  scenario = "ok",
  extra: Record<string, string> = {},
  timeout = 2000,
) {
  const log = join(directory, `${sequence++}.jsonl`);
  logs.push(log);
  const call = createCaller({
    server: {
      command: process.execPath,
      args: [stub],
      env: { STUB_SCENARIO: scenario, STUB_LOG: log, ...extra },
    },
    timeout,
  });
  return { call, service: meetingsApi(call), log };
}
async function entries(path: string) {
  return (await readFile(path, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

after(async () => {
  try {
    for (const log of logs) {
      for (const first of (await entries(log)).filter((entry) => entry.pid)) {
        assert.equal(
          first.noLaunch,
          "1",
          "every helper must disable automatic app launch",
        );
        assert.throws(
          () => process.kill(first.pid, 0),
          { code: "ESRCH" },
          "stub helper must have exited",
        );
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("tests cannot accidentally spawn the real helper", async () => {
  await assert.rejects(callYogurt("list_meetings"), /must provide a stub/);
});

test("Search Meetings maps meeting_id and fetches the selected detail", async () => {
  const { service, log } = fixture();
  const rows = await service.search(" herbs ");
  assert.deepEqual(rows, [
    {
      id: "fictional-garden",
      title: "Community garden",
      start: "2026-04-02T15:00:00.000Z",
      snippet: "Plant **herbs** by the path.",
    },
  ]);
  const detail = await service.meeting(rows[0].id);
  const rendered = meetingMarkdown(detail);
  assert.match(rendered, /Community garden/);
  assert.match(rendered, /Mira Example/);
  assert.match(rendered, /Plant herbs/);
  assert.match(rendered, /2026/);
  assert.deepEqual(
    (await entries(log))
      .filter((entry) => entry.name)
      .map((entry) => [entry.name, entry.args]),
    [
      ["search", { query: "herbs", limit: 100 }],
      ["get_meeting", { id: "fictional-garden" }],
    ],
  );
});

test("Recent Meetings sorts newest first and supports older records", async () => {
  const { service } = fixture();
  assert.deepEqual(
    (await service.recent()).map((row) => row.id),
    ["fictional-library", "fictional-garden"],
  );
  assert.deepEqual(
    (await service.recent("2026-04-03T00:00:00Z")).map((row) => row.id),
    ["fictional-garden"],
  );
  const emptySummary = meetingMarkdown(
    await service.meeting("fictional-library"),
  );
  assert.match(emptySummary, /no summary yet/);
  assert.match(emptySummary, /No attendees/);
});

test("copy transcript and Markdown export preserve the text response", async () => {
  const { service, log } = fixture();
  assert.equal(
    await service.transcript("fictional-garden"),
    "[00:04] Mira Example: Plant herbs by the path.",
  );
  const markdown = await service.markdown("fictional-garden");
  assert.match(markdown, /## Transcript/);
  const path = await saveMarkdown(
    "../../Garden / : meeting",
    markdown,
    directory,
  );
  assert.equal(await readFile(path, "utf8"), markdown);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal(resolve(path, ".."), directory);
  assert.notEqual(
    await saveMarkdown("../../Garden / : meeting", markdown, directory),
    path,
  );
  assert.deepEqual(
    (await entries(log))
      .filter((entry) => entry.name)
      .map((entry) => entry.args),
    [
      { id: "fictional-garden", format: "text" },
      { id: "fictional-garden", side: "summary" },
    ],
  );
  await assert.rejects(
    saveMarkdown("Meeting", markdown, join(directory, "missing")),
    /could not be saved/,
  );
});

test("Upcoming Meetings maps calendar data and starts with the exact event ID", async () => {
  const { service, log } = fixture();
  const [event] = await service.upcoming();
  assert.equal(event.event_id, "fictional-event");
  assert.equal(event.attendees[0].email, "mira@example.invalid");
  assert.equal(event.meeting_id, null);
  assert.equal(
    await service.recording("start", event.event_id),
    "Yogurt is recording.",
  );
  assert.deepEqual(
    (await entries(log))
      .filter((entry) => entry.name)
      .map((entry) => [entry.name, entry.args]),
    [
      ["upcoming_meetings", {}],
      ["start_recording", { event_id: "fictional-event" }],
    ],
  );
});

for (const [action, text] of Object.entries({
  start: "Yogurt is recording.",
  stop: "Recording has stopped.",
  pause: "Recording is paused.",
  resume: "Recording has resumed.",
})) {
  test(`${action} recording command maps success and calls only its own tool`, async () => {
    const { service, log } = fixture();
    assert.equal(
      await service.recording(action as "start" | "stop" | "pause" | "resume"),
      text,
    );
    assert.deepEqual(
      (await entries(log))
        .filter((entry) => entry.name)
        .map((entry) => [entry.name, entry.args]),
      [[`${action}_recording`, {}]],
    );
  });
}

test("Ask Yogurt keeps numbered source meetings and partial-answer status", async () => {
  const { service } = fixture("partial");
  const result = await service.ask("What did we decide?");
  assert.equal(result.sources[0].meeting_id, "fictional-garden");
  assert.equal(result.sources[0].at, "00:04");
  const rendered = answerMarkdown(result);
  assert.match(rendered, /We decided to plant herbs\. \[1\]/);
  assert.match(rendered, /\[1\] Community garden/);
  assert.match(rendered, /answer stopped before it was complete/);
  assert.match(rendered, /Plant herbs by the path/);
});

test("all list and answer empty results have defined states", async () => {
  const { service } = fixture("empty");
  assert.deepEqual(await service.recent(), []);
  assert.deepEqual(await service.search("nothing"), []);
  assert.deepEqual(await service.upcoming(), []);
  assert.match(
    answerMarkdown(await service.ask("Anything?")),
    /No meetings were cited/,
  );
});

for (const [scenario, expected] of Object.entries({
  "reads-off": states.reads,
  "writes-off": states.writes,
  closed: states.closed,
  "calendar-off": states.calendar,
  "invalid-json": states.invalid,
  "invalid-shape": states.invalid,
  "non-text": states.invalid,
  disconnect: states.connection,
  "rpc-error": states.connection,
})) {
  test(`MCP reports ${scenario} without leaking protocol details`, async () => {
    const { service } = fixture(scenario);
    await assert.rejects(
      scenario === "calendar-off"
        ? service.upcoming()
        : scenario === "writes-off"
          ? service.recording("start")
          : service.recent(),
      { message: expected },
    );
  });
}

for (const scenario of ["hang-connect", "hang-tool"]) {
  test(`${scenario} times out and closes the child`, async () => {
    const { service } = fixture(scenario, {}, 300);
    await assert.rejects(service.recent(), { message: states.timeout });
  });
}

test("aborting an in-flight request closes the child without another request", async () => {
  const { service, log } = fixture("hang-tool");
  const controller = new AbortController();
  const promise = service.recent(undefined, 100, controller.signal);
  const timer = setTimeout(() => controller.abort(), 300);
  try {
    await assert.rejects(promise);
  } finally {
    clearTimeout(timer);
  }
  assert.equal((await entries(log)).filter((entry) => entry.name).length, 1);
});

test("failed recording operations are never retried", async () => {
  const { service, log } = fixture("disconnect");
  await assert.rejects(service.recording("start"), {
    message: states.connection,
  });
  assert.equal((await entries(log)).filter((entry) => entry.name).length, 1);
});

test("recording refusals, model download, missing meeting, and input validation", async () => {
  for (const [message, expected] of [
    [
      'Yogurt is already recording "Fictional meeting" (fictional-id). Stop it first (stop_recording).',
      "Yogurt is already recording a meeting.",
    ],
    ["Yogurt is not recording.", "Yogurt is not recording a meeting."],
    ["The recording is already paused.", "The recording is already paused."],
    ["The recording is not paused.", "The recording is not paused."],
    [
      "Yogurt's notes model is still downloading, so it can't answer questions yet.",
      "Yogurt can answer questions once its notes model finishes downloading.",
    ],
    [
      "Yogurt is recording a meeting, and on this Mac it answers questions once the recording ends.",
      "Yogurt can answer questions once the recording ends.",
    ],
  ]) {
    const { call } = fixture("refusal", { STUB_REFUSAL: message });
    await assert.rejects(call("start_recording"), { message: expected });
  }
  const { service } = fixture();
  await assert.rejects(service.meeting("missing"), /no longer available/);
  await assert.rejects(service.search("  "), /between 1 and 4000/);
  await assert.rejects(service.ask("a".repeat(4001)), /between 1 and 4000/);
  await assert.rejects(service.recent(undefined, 101), /between 1 and 100/);
  await assert.rejects(service.recent("not-a-date"), /ISO date/);
  assert.equal(
    errorMessage(new Error("sensitive text")),
    "Yogurt could not complete this request. You can try again.",
  );
  assert.doesNotMatch(errorMessage(refusal("sensitive text")), /sensitive/);
});

test("all AI tool entrypoints use the same tested stub mappings and recording confirmations", async () => {
  const { service } = fixture();
  for (const key of Object.keys(api) as (keyof typeof api)[])
    mock.method(api, key, service[key]);
  try {
    assert.equal(
      (await searchTool({ query: "herbs" }))[0].id,
      "fictional-garden",
    );
    assert.equal(
      (await meetingTool({ id: "fictional-garden" })).summary,
      "## Decision\n\nPlant herbs by the path.",
    );
    assert.match(
      await transcriptTool({ id: "fictional-garden" }),
      /Mira Example/,
    );
    assert.equal(
      (await askTool({ question: "What did we decide?" })).sources.length,
      1,
    );
    assert.equal((await listTool({ limit: 1 })).length, 1);
    assert.equal((await upcomingTool())[0].event_id, "fictional-event");
    assert.equal(
      await startTool({ event_id: "fictional-event" }),
      "Yogurt is recording.",
    );
    assert.equal(await stopTool(), "Recording has stopped.");
    assert.match(
      (await startConfirmation({ event_id: "fictional-event" }))!.message!,
      /microphone and call audio/,
    );
    assert.match(
      (await stopConfirmation({}))!.message!,
      /stop the current recording/,
    );
  } finally {
    mock.restoreAll();
  }
});

test("manifest exposes only requested Mac commands and explicit AI tools", async () => {
  const manifest = JSON.parse(await readFile(resolve("package.json"), "utf8"));
  assert.deepEqual(manifest.platforms, ["macOS"]);
  assert.equal(manifest.commands.length, 8);
  assert.equal(manifest.tools.length, 8);
  assert.equal(
    manifest.ai?.mcp,
    undefined,
    "never expose unrestricted MCP write tools",
  );
  assert.equal(
    manifest.scripts.build,
    "ray build -e dist",
    "build must stay outside Raycast installation",
  );
  assert.equal(manifest.scripts.dev, undefined);
  for (const command of manifest.commands.filter((command: { name: string }) =>
    command.name.endsWith("-recording"),
  )) {
    assert.equal(command.mode, "no-view");
  }
});
