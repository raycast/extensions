// AI Agents (2026-12-23): the page's and the home-screen widget's figures. The sizes come off a real folder (`du`), the
// rest out of files shaped as Mint writes them; Optimize runs the real step against a stand-in mint-cli.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  agentFolders,
  agentStats,
  agentsAnswer,
  agentsTotal,
  isStaleOffer,
  parseClaims,
  parseOffer,
  parseReport,
  withMeasured,
} from "../src/agents-model.ts";
import type { Agent, AgentsAnswer, LiveSizes } from "../src/agents-model.ts";
import type { FolderHistory } from "../src/growth-history.ts";
import { localDay } from "../src/growth-history.ts";
import { windowWords } from "../src/growth-parts.ts";
import { agentOf, sourceOf } from "../src/mint-model.ts";
import { rowFits } from "../src/mint-visuals.ts";
import { formatCompact } from "../src/mint-cli.ts";

register("./raycast-api-hook.mjs", import.meta.url);
const read = await import("../src/agents-read.ts");
const { lookedOffer, optimizeAgent } = await import("../src/agents-optimize.ts");
const { Cache } = (await import("./raycast-api-stub.mjs")) as unknown as {
  Cache: new (options: { namespace: string }) => { clear: () => void; set: (key: string, value: string) => void };
};
const forget = () => ["mint-agents", "mint-recent"].forEach((namespace) => new Cache({ namespace }).clear());

const HOME = "/Users/person";
const MB = 1e6;
const GB = 1e9;
const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 16, 0).getTime();

const live = (tools: Record<string, [number, Record<string, number>?]>): LiveSizes => ({
  at: NOW,
  tools: Object.fromEntries(
    Object.entries(tools).map(([tool, [bytes, parts = {}]]) => [
      tool,
      { bytes, parts: Object.entries(parts).map(([name, size]) => ({ name, bytes: size })), folder: `${HOME}/.x` },
    ]),
  ),
});
/** Mint's folder history: sizes in KiB by days ago, newest last; undefined where Mint recorded none. */
const history = (rows: Record<string, Array<number | undefined>>, daysAgo: number[]): FolderHistory => {
  const readAt = daysAgo.map((days) => NOW - days * DAY);
  const paths = Object.keys(rows);
  return {
    days: readAt.map(localDay),
    readAt,
    paths,
    kib: daysAgo.map((_, column) => Float64Array.from(paths, (path) => rows[path][column] ?? -1)),
    newestAt: readAt[readAt.length - 1],
  } as FolderHistory;
};
const kib = (bytes: number) => bytes / 1024;
const one = (answer: AgentsAnswer | undefined, tool: string): Agent => {
  const found = answer?.agents.find((agent) => agent.tool === tool);
  assert.ok(found, tool);
  return found;
};

test("both Claudes are two tools here, and one source everywhere else", () => {
  assert.equal(agentOf(`${HOME}/Library/Application Support/Claude/vm_bundles/x`, HOME), "claudeDesktop");
  assert.equal(agentOf(`${HOME}/.claude/projects/a.jsonl`, HOME), "claudeCode");
  assert.equal(agentOf(`${HOME}/.claude-other/a`, HOME), undefined);
  assert.equal(sourceOf(`${HOME}/Library/Application Support/Claude/a`, HOME), sourceOf(`${HOME}/.claude/a`, HOME));
});

test("the size is what the disk says now; Mint's older record is the trend, never the size", () => {
  // Yukun's Mac, 2026-12-23: Mint's last record was five days old and missed 2.7 GB of Gemini's.
  const answer = agentsAnswer({
    home: HOME,
    live: live({ geminiCLI: [3.5 * GB, { antigravity: 3.5 * GB }] }),
    history: history({ [`${HOME}/.gemini`]: [kib(0.6 * GB), kib(0.69 * GB), kib(0.7 * GB)] }, [20, 8, 5]),
  });
  const gemini = one(answer, "geminiCLI");
  assert.equal(gemini.bytes, 3.5 * GB);
  assert.equal(Math.round(gemini.week! / MB), 2810);
  assert.equal(windowWords(answer!.weekFrom!, answer!.at), "in 7 days");
});

test("with nothing to stand in, a page measures again by itself before it says anything", async () => {
  const home = mkdtempSync(join(tmpdir(), "mint-agents-again-"));
  const folder = join(home, "Mint");
  const live = { at: Date.now(), tools: {} };
  const look = async (answers: Array<typeof live | undefined>, stop?: AbortController) => {
    const waits: Array<number | undefined> = [];
    let still = 0;
    const measure = async (_home?: string, _signal?: AbortSignal, waitMs?: number) => {
      waits.push(waitMs);
      if (stop && waits.length === 2) stop.abort();
      return answers[waits.length - 1];
    };
    const found = await read.readAgentsPatiently({
      home,
      folder,
      mint: false,
      measure,
      pauseMs: 0,
      signal: stop?.signal,
      onStill: () => still++,
    });
    return { found: found !== undefined, asked: waits.length, still, waits };
  };
  try {
    const once = await look([live]);
    assert.deepEqual([once.found, once.asked, once.still], [true, 1, 0]);
    // The first wait is the widget's 20 s, every later one what is left of the page's five minutes.
    const third = await look([undefined, undefined, live]);
    assert.deepEqual([third.found, third.asked, third.still], [true, 3, 1]);
    assert.equal(third.waits[0], undefined);
    for (const wait of third.waits.slice(1)) assert.ok(wait! > read.MEASURE_MS && wait! <= read.PAGE_MEASURE_MS);
    // It ends: a disk that never answers is asked three times, and a closed page asks no more.
    const never = await look([]);
    assert.deepEqual([never.found, never.asked], [false, 3]);
    const closed = await look([], new AbortController());
    assert.deepEqual([closed.found, closed.asked], [false, 2]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("when the disk did not answer, Mint's record stands in, dated as it is", () => {
  const answer = agentsAnswer({
    home: HOME,
    history: history(
      { [`${HOME}/.codex`]: [kib(1 * GB), kib(2 * GB)], [`${HOME}/.codex/sessions`]: [undefined, kib(1.5 * GB)] },
      [9, 1],
    ),
  });
  assert.equal(answer!.at, NOW - DAY);
  const codex = one(answer, "codex");
  assert.equal(codex.bytes, 2 * GB);
  assert.equal(codex.parts[0].title, "Conversations");
  assert.equal(Math.round(codex.week! / GB), 1);
});

test("a tool Raycast looked for and did not find is gone; another app's container is as Mint recorded it", () => {
  const rows = {
    [`${HOME}/.cursor`]: [kib(2 * GB), kib(2 * GB)],
    [`${HOME}/Library/Containers/com.openai.chat`]: [kib(1 * GB), kib(1 * GB)],
  };
  const answer = agentsAnswer({ home: HOME, live: live({ codex: [GB] }), history: history(rows, [9, 1]) });
  assert.deepEqual(answer!.agents.map((agent) => agent.tool).sort(), ["chatGPTDesktop", "codex"]);
});

test("no growth is claimed for a tool no record has, nor with nothing earlier to compare", () => {
  const recorded = history({ [`${HOME}/.codex`]: [kib(GB), kib(GB)] }, [9, 1]);
  const answer = agentsAnswer({ home: HOME, live: live({ codex: [GB], claudeCode: [5 * GB] }), history: recorded });
  assert.equal(one(answer, "claudeCode").week, undefined);
  const first = agentsAnswer({ home: HOME, live: live({ codex: [GB] }) });
  assert.equal(one(first, "codex").week, undefined);
  assert.equal(first!.weekFrom, undefined);
  assert.equal(agentsTotal(first!.agents).grew, undefined);
});

test("where Mint has no record yet, Raycast's own daily readings make the trend", () => {
  const days = [3, 2, 1].map((ago) => ({ at: NOW - ago * DAY, tools: { codex: (10 - ago) * 100 * MB } }));
  const answer = agentsAnswer({ home: HOME, live: live({ codex: [GB] }), days });
  assert.equal(Math.round(one(answer, "codex").week! / MB), 300);
  assert.match(windowWords(answer!.weekFrom!, answer!.at), /^since /);
  // A day Mint recorded is Mint's.
  const both = agentsAnswer({
    home: HOME,
    live: live({ codex: [GB] }),
    days,
    history: history({ [`${HOME}/.codex`]: [kib(500 * MB)] }, [2]),
  });
  assert.equal(Math.round(one(both, "codex").week! / MB), 300);
});

test("parts have a person's words, add up to the tool, and never number more than five", () => {
  const sizes = {
    sessions: 500 * MB,
    archived_sessions: 200 * MB,
    worktrees: 90 * MB,
    plugins: 60 * MB,
    "Code Cache": 30 * MB,
    GPUCache: 20 * MB,
    logs: 15 * MB,
    "x-unknown": 12 * MB,
  };
  const codex = one(agentsAnswer({ home: HOME, live: live({ codex: [1000 * MB, sizes] }) }), "codex");
  assert.deepEqual(
    codex.parts.map((part) => part.title),
    ["Conversations", "Worktrees", "Plugins", "Caches", "Everything else"],
  );
  // Conversations the person archived are hers to decide, not part of what stays.
  assert.deepEqual(
    codex.files.map(({ way, kind, bytes }) => [way, kind, bytes]),
    [["yours", "archive", 200 * MB]],
  );
  assert.equal(
    codex.parts.reduce((sum, part) => sum + part.bytes, 0),
    800 * MB,
  );
  const caches = one(
    agentsAnswer({ home: HOME, live: live({ codex: [50 * MB, { "Code Cache": 30 * MB, GPUCache: 20 * MB }] }) }),
    "codex",
  );
  assert.deepEqual(
    caches.parts.map(({ title, bytes }) => [title, bytes]),
    [["Caches", 50 * MB]],
  );
});

const offerFile = (
  files: Array<Record<string, unknown>>,
  given = {},
  scannedAt = new Date(NOW - DAY).toISOString(),
) => ({
  scannedAt,
  compressions: files,
  groups: [
    {
      keeper: `${HOME}/.codex/a`,
      victims: [`${HOME}/.codex/b`, `${HOME}/Movies/c`],
      victimPrivateBytes: [40 * MB, GB],
    },
  ],
  given,
});

test("what can come back: files and copies of a tool, not one that changed or that Free Disk clears whole", () => {
  const offer = parseOffer(
    offerFile(
      [
        { path: `${HOME}/.codex/sessions/1.jsonl`, savingBytes: 100 * MB, size: 5, modifiedNs: 1e18 },
        { path: `${HOME}/.codex/sessions/changed.jsonl`, savingBytes: 900 * MB },
        { path: `${HOME}/.codex/cache/deep/2.bin`, savingBytes: 700 * MB },
        { path: `${HOME}/Documents/3.pages`, savingBytes: 800 * MB },
      ],
      { "agent:codex": { sharedBytes: 10 * MB, compressedBytes: 20 * MB }, documents: { sharedBytes: GB } },
    ),
    HOME,
  );
  const claims = parseClaims(
    {
      result: {
        items: [
          { path: `${HOME}/.codex/cache`, sizeBytes: 750 * MB, category: "dev-caches", maxRecommendedAction: "trash" },
          // A large file of the person's own is offered to be stored smaller before it is a choice to delete.
          {
            path: `${HOME}/.codex/sessions/1.jsonl`,
            sizeBytes: 1,
            category: "large-files",
            maxRecommendedAction: "review",
          },
        ],
      },
    },
    HOME,
  );
  const codex = one(
    agentsAnswer({
      home: HOME,
      live: live({ codex: [2 * GB] }),
      offer,
      claims,
      unchanged: (file) => !file.path.includes("changed"),
    }),
    "codex",
  );
  assert.equal(codex.back, 140 * MB);
  assert.equal(codex.backFiles, 2);
  assert.equal(codex.given, 30 * MB);
  assert.equal(codex.safe, 750 * MB);
});

test("a newer look from Raycast says what can come back; Mint's next Scan replaces it", () => {
  const offer = parseOffer(offerFile([{ path: `${HOME}/.codex/s`, savingBytes: 100 * MB }]), HOME);
  const at = (look: number) =>
    agentsAnswer({
      home: HOME,
      live: live({ codex: [2 * GB] }),
      offer,
      look: { at: look, back: { codex: { bytes: 0, files: 0 } } },
    })!;
  assert.equal(one(at(NOW), "codex").back, 0);
  assert.equal(at(NOW).offerAt, NOW);
  assert.equal(one(at(NOW - 2 * DAY), "codex").back, 140 * MB);
  assert.equal(parseOffer({ compressions: [] }, HOME), undefined);
  assert.equal(parseOffer(undefined, HOME), undefined);
});

test("a conversation is one a person started, and recent by when it was used", () => {
  const generatedAt = new Date(NOW).toISOString();
  const used = (days: number, isSubagent = false) => ({
    lastUsedAt: new Date(NOW - days * DAY).toISOString(),
    isSubagent,
  });
  const report = parseReport({
    generatedAt,
    tools: [
      {
        tool: "claudeCode",
        totalBytes: 1,
        sessions: { count: 547, subagentCount: 329, activeSessions: [used(1), used(2, true), used(12)] },
      },
      { tool: "cursor", totalBytes: 1 },
    ],
  });
  assert.deepEqual(report!.tools.claudeCode.conversations, { count: 218, recent: 1 });
  assert.equal(report!.tools.cursor.conversations, undefined);
  assert.equal(parseReport({ tools: [] }), undefined);
});

const agent = (fields: Partial<Agent>): Agent => ({
  tool: "codex",
  title: "Codex",
  kind: "agent",
  bytes: 9 * GB,
  parts: [],
  back: 0,
  backFiles: 0,
  backCopies: 0,
  given: 0,
  safe: 0,
  yours: 0,
  files: [],
  ...fields,
});

test("a sliver nobody named is not a row", () => {
  const titles = (rest: number) =>
    one(
      agentsAnswer({ home: HOME, live: live({ codex: [1 * GB, { sessions: 1 * GB - rest, "x-unknown": rest }] }) }),
      "codex",
    ).parts.map((part) => part.title);
  assert.deepEqual(titles(5 * MB), ["Conversations"]);
  assert.deepEqual(titles(50 * MB), ["Conversations", "Everything else"]);
});

test("what came back is what the run measured, not the estimate Mint wrote down", () => {
  const offer = { at: NOW, files: [], given: { codex: 582 * MB, claudeCode: 100 * MB }, givenMeasuredAt: NOW - DAY };
  const more = { codex: { bytes: 205 * MB, at: NOW } };
  assert.deepEqual(withMeasured(offer, more)!.given, { codex: 787 * MB, claudeCode: 100 * MB });
  // Mint's record starting over is not hidden behind an old correction.
  assert.deepEqual(withMeasured({ ...offer, given: { codex: 0 } }, more)!.given, { codex: 0 });
  assert.equal(withMeasured(undefined, more), undefined);
  // A Scan that measured the files after the run has the real figure already: nothing is counted twice.
  const scanned = { ...offer, given: { codex: 787 * MB }, givenMeasuredAt: NOW + 60_000 };
  assert.deepEqual(withMeasured(scanned, more)!.given, { codex: 787 * MB });
});

test("runs add up until Mint measures the files itself, read back from its own file", async () => {
  forget();
  const { home, folder } = madeHome();
  const record = (codex: number, measuredAt: number) =>
    writeFileSync(
      join(folder, "clone-dedupe-scan.json"),
      JSON.stringify({
        scannedAt: new Date(NOW).toISOString(),
        givenMeasuredAt: new Date(measuredAt).toISOString(),
        given: { "agent:codex": { compressedBytes: codex, sharedBytes: 0, files: 1 } },
      }),
    );
  const given = async () =>
    (await read.readAgents({ home, folder, mint: true }))!.answer.agents.find((a) => a.tool === "codex")!.given;
  try {
    record(0, NOW - DAY);
    const start = await read.recordedGiven("codex", folder);
    record(582 * MB, NOW - DAY);
    const first = await read.recordedGiven("codex", folder);
    read.keepMeasured("codex", 787 * MB, start, first, NOW);
    assert.equal(await given(), 787 * MB);
    record(682 * MB, NOW - DAY);
    const second = await read.recordedGiven("codex", folder);
    read.keepMeasured("codex", 120 * MB, first, second, NOW + 1_000);
    assert.equal(await given(), 907 * MB);
    record(907 * MB, NOW + 60_000);
    assert.equal(await given(), 907 * MB);
    // The next run starts from what Mint measured, not from the older difference.
    const third = await read.recordedGiven("codex", folder);
    record(957 * MB, NOW + 60_000);
    read.keepMeasured("codex", 70 * MB, third, await read.recordedGiven("codex", folder), NOW + 120_000);
    assert.equal(await given(), 977 * MB);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a row shows its dots only where Raycast has room for them", () => {
  assert.equal(rowFits("Claude Desktop", "13.4 GB", 24), true);
  assert.equal(rowFits("VS Code AI extensions", "1.2 GB", 24), false);
});

test("the widget is fresh for ten minutes, for half a minute with no AI tool, and never past a change of Mint's", () => {
  const readAt = (agents: Agent[]) => ({ answer: { at: NOW, agents }, stamp: "a" }) as never;
  assert.equal(read.isFresh(readAt([agent({})]), NOW + 9 * 60_000, "a"), true);
  assert.equal(read.isFresh(readAt([agent({})]), NOW + 11 * 60_000, "a"), false);
  assert.equal(read.isFresh(readAt([agent({})]), NOW + 1_000, "b"), false);
  assert.equal(read.isFresh(readAt([]), NOW + 20_000, "a"), true);
  assert.equal(read.isFresh(readAt([]), NOW + 31_000, "a"), false);
  assert.equal(read.isFresh(undefined, NOW, "a"), false);
});

test("the widget: the total first, what grew by the tools that grew, and only figures there are", () => {
  const answer: AgentsAnswer = {
    at: NOW,
    weekFrom: NOW - 7 * DAY,
    offerAt: NOW - DAY,
    agents: [
      agent({ tool: "claudeDesktop", title: "Claude Desktop", bytes: 13 * GB, week: -2.9 * GB, back: 250 * MB }),
      agent({ tool: "geminiCLI", title: "Gemini CLI", bytes: 3.5 * GB, week: 2.8 * GB, given: 60 * MB }),
      agent({ bytes: 1 * GB, week: 100 * MB, back: 2 * MB }),
    ],
  };
  const stats = agentStats(answer, windowWords);
  assert.deepEqual(
    stats.map((stat) => [stat.id, formatCompact(stat.bytes), stat.title, stat.tool]),
    [
      ["total", "17.5 GB", "AI on this Mac", "claudeDesktop"],
      // A tool that shrank does not hide what the others added.
      ["grew", "2.9 GB", "This week, mostly Gemini CLI", "geminiCLI"],
      ["back", "250 MB", "Can come back", "claudeDesktop"],
      ["given", "60 MB", "Already back", "geminiCLI"],
    ],
  );
  // Four figures fill a full-width card, and each has an id of its own (Raycast refuses two alike).
  assert.ok(stats.length <= 4 && new Set(stats.map((stat) => stat.id)).size === stats.length);
  assert.deepEqual(
    agentStats({ at: NOW, agents: [agent({})] }, windowWords).map((stat) => stat.id),
    ["total"],
  );
  assert.deepEqual(agentStats({ at: NOW, agents: [] }, windowWords), []);
  const since = agentStats({ ...answer, weekFrom: NOW - 3 * DAY }, windowWords)[1].title;
  assert.equal(since, "Since Dec 20, mostly Gemini CLI");
  assert.equal(isStaleOffer(NOW - 6 * DAY, NOW), false);
  assert.equal(isStaleOffer(NOW - 8 * DAY, NOW), true);
  assert.equal(isStaleOffer(undefined, NOW), false);
});

/** A home folder with two tools in it, and Mint's support folder beside it. */
function madeHome() {
  const home = mkdtempSync(join(tmpdir(), "mint-agents-"));
  const put = (path: string, bytes: number) => {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), Buffer.alloc(bytes, 1));
  };
  put(".codex/sessions/2026/a.jsonl", 3 * 1024 * 1024);
  put(".codex/thread.sqlite", 2 * 1024 * 1024);
  put(".gemini/antigravity/brain/work/file.bin", 4 * 1024 * 1024);
  put(".gemini/antigravity/conversations/1.db", 1024 * 1024);
  put("Library/Containers/com.openai.chat/Data/x", 2 * 1024 * 1024);
  const folder = join(home, "Mint");
  mkdirSync(folder);
  return { home, folder };
}

test("the disk is measured as it is: parts by folder, a tool's databases, and never another app's container", async () => {
  const { home } = madeHome();
  try {
    const sizes = await read.measureAgents(home);
    assert.deepEqual(Object.keys(sizes!.tools).sort(), ["codex", "geminiCLI"]);
    const parts = (tool: string) =>
      Object.fromEntries(sizes!.tools[tool].parts.map((part) => [part.name, Math.round(part.bytes / (1024 * 1024))]));
    assert.deepEqual(parts("codex"), { sessions: 3, databases: 2 });
    // Opened: "Antigravity" alone would say nothing.
    assert.deepEqual(parts("geminiCLI"), {
      "antigravity/brain": 4,
      "antigravity/conversations": 1,
      databases: 0,
    });
    assert.equal(sizes!.tools.codex.folder, join(home, ".codex"));
    assert.deepEqual((await read.measureAgents(join(home, "nobody")))!.tools, {});
    assert.equal(await read.measureAgents(home, AbortSignal.abort()), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a Mac Mint never scanned still has its sizes; what Mint writes later is seen by its stamp", async () => {
  forget();
  const { home, folder } = madeHome();
  try {
    const first = await read.readAgents({ home, folder, mint: true });
    assert.equal(first!.scanned, false);
    assert.equal(first!.answer.offerAt, undefined);
    assert.deepEqual(first!.answer.agents.map((entry) => entry.title).sort(), ["Codex", "Gemini CLI"]);
    assert.deepEqual(read.keptAgents(true), JSON.parse(JSON.stringify(first)));
    const session = join(home, ".codex/sessions/2026/a.jsonl");
    const stat = statSync(session);
    const offer = (modifiedNs: number) =>
      JSON.stringify({
        scannedAt: new Date().toISOString(),
        compressions: [{ path: session, savingBytes: 2 * MB, size: stat.size, modifiedNs }],
      });
    writeFileSync(join(folder, "clone-dedupe-scan.json"), offer(stat.mtimeMs * 1e6));
    assert.notEqual(read.agentsStamp(folder, true), first!.stamp);
    const second = await read.readAgents({ home, folder, mint: true });
    assert.equal(one(second!.answer, "codex").back, 2 * MB);
    // The conversation went on since the Scan: Optimize would leave it, so it is not promised.
    utimesSync(session, new Date(), new Date(Date.now() + 60_000));
    assert.equal(one((await read.readAgents({ home, folder, mint: true }))!.answer, "codex").back, 0);
    // Mint gone, or back: the answer kept from before is not drawn, and the page reads again.
    assert.equal(read.keptAgents(false), undefined);
    assert.notEqual(read.agentsStamp(folder, false), read.agentsStamp(folder, true));
    // Half written: the rest is still said.
    writeFileSync(join(folder, "clone-dedupe-scan.json"), '{"scannedAt": "2026');
    assert.equal(one((await read.readAgents({ home, folder, mint: true }))!.answer, "codex").back, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the history is read for the tools' folders only", () => {
  const wanted = agentFolders(HOME);
  assert.equal(wanted(`${HOME}/.codex`), true);
  assert.equal(wanted(`${HOME}/.codex/sessions`), true);
  assert.equal(wanted(`${HOME}/.codex/sessions/2026`), false);
  assert.equal(wanted(`${HOME}/Movies`), false);
});

/** A stand-in mint-cli that writes down each request and answers from the case's replies. */
function standIn(replies: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), "mint-agents-cli-"));
  const path = join(dir, "mint-cli");
  const log = join(dir, "sent.jsonl");
  writeFileSync(join(dir, "replies.json"), JSON.stringify(replies));
  writeFileSync(
    path,
    `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs");
const request = JSON.parse(Buffer.from(process.argv[process.argv.indexOf("--request-base64") + 1], "base64").toString("utf8"));
appendFileSync(${JSON.stringify(log)}, JSON.stringify(request) + "\\n");
const reply = JSON.parse(readFileSync(${JSON.stringify(join(dir, "replies.json"))}, "utf8"))[request.action];
process.stdout.write(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: request.action, ok: Boolean(reply), error: reply ? undefined : "no reply", ...reply }));
`,
  );
  chmodSync(path, 0o755);
  const sent = () =>
    readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { action: string; itemIDs?: string[]; includeCompressions?: boolean });
  return { cli: path, sent, end: () => rmSync(dir, { recursive: true, force: true }) };
}
const trust = async () => true;
const COPIES = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    { id: "X1", path: `${HOME}/.codex/sessions/1.jsonl`, estimatedSavingBytes: 300 * MB, kind: "compression" },
    { id: "X2", path: `${HOME}/.codex/sessions/2.jsonl`, estimatedSavingBytes: 200 * MB, kind: "compression" },
    { id: "X3", path: `${HOME}/.codex/cache/3`, estimatedSavingBytes: 100 * MB, kind: "compression" },
    { id: "C1", path: `${HOME}/.claude/projects/1.jsonl`, estimatedSavingBytes: 50 * MB, kind: "compression" },
    { id: "M1", path: `${HOME}/Movies/clip.mov`, estimatedSavingBytes: 900 * MB },
  ],
};
const PRESENT = { offeredItemIDs: ["X1", "X2", "C1", "M1"], supersededDiskItemIDs: [] };

test("Optimize Codex sends Codex's files and nothing else, then says what is left", async () => {
  forget();
  const mint = standIn({
    "disk.optimize.scan": COPIES,
    "disk.optimize.present": PRESENT,
    "disk.optimize": { reclaimedBytes: 500 * MB, cancelled: false, failures: [] },
  });
  try {
    const steps: string[] = [];
    const end = await optimizeAgent({
      cli: mint.cli,
      tool: "codex",
      home: HOME,
      said: (step) => steps.push(step.step),
      verify: trust,
    });
    assert.deepEqual(steps, ["looking", "optimizing"]);
    assert.deepEqual(
      mint.sent().map((request) => request.action),
      ["disk.optimize.scan", "disk.optimize.present", "disk.optimize"],
    );
    assert.equal(mint.sent()[0].includeCompressions, true);
    // X3 is under a row Free Disk clears whole; C1 is Claude Code's; M1 the person's film.
    assert.deepEqual(mint.sent()[2].itemIDs, ["X1", "X2"]);
    assert.equal(end.status === "ran" && end.outcome.receipt.bytes, 500 * MB);
    assert.deepEqual(read.keptLook()!.back, {
      codex: { bytes: 0, files: 0, copies: 0 },
      claudeCode: { bytes: 50 * MB, files: 1, copies: 0 },
    });
  } finally {
    mint.end();
  }
});

test('a kept look or a kept "what is left" that is not whole is let go, never read into a page', async () => {
  const store = await import("../src/recent-store.ts");
  const now = Date.now();
  const broken = [null, 3, "x", {}, { at: now }, { at: now, back: null }, { at: now, back: { codex: null } }];
  for (const one of [...broken, { at: now, back: { codex: { files: 2 } } }]) {
    read.keepLook(one as never);
    assert.equal(read.keptLook(), undefined, JSON.stringify(one));
  }
  for (const data of [null, {}, { bytes: null }, { bytes: "9" }, { bytes: -1 }, { bytes: 0 }]) {
    store.keepRecent("optimizable-left", { at: now, data });
    assert.equal(store.optimizableLeft(), undefined, JSON.stringify(data));
  }
  store.noteOptimizableLeft(5 * MB, now + 5 * 86_400_000);
  assert.equal(store.optimizableLeft(), undefined, "a clock that was ahead");
  store.noteOptimizableLeft(5 * MB, now);
  assert.deepEqual(store.optimizableLeft(), { at: now, bytes: 5 * MB });
  store.forgetOptimizableLeft();
});

test("a look kept under a clock that was ahead is not used, and the next one takes its place", () => {
  const back = { codex: { bytes: 3 * MB, files: 1, copies: 0 } };
  read.keepLook({ at: Date.now() + 5 * 86_400_000, back: {} });
  assert.equal(read.keptLook(), undefined);
  // `keepLookOf` keeps a look only when it is newer than the kept one: the wrong one stood before every look since.
  read.keepLook({ at: Date.now() - 1_000, back });
  assert.deepEqual(read.keptLook()!.back, back);
});

test("a look optimizes nothing, and Optimize after it uses what Mint still holds without looking again", async () => {
  forget();
  const mint = standIn({
    "disk.optimize.scan": COPIES,
    "disk.optimize.present": PRESENT,
    "disk.optimize": { reclaimedBytes: 50 * MB, cancelled: false, failures: [] },
  });
  try {
    const input = { cli: mint.cli, home: HOME, said: () => undefined, verify: trust };
    const looked = await optimizeAgent({ ...input, tool: "codex", lookOnly: true });
    assert.deepEqual(looked, { status: "looked", bytes: 550 * MB });
    assert.equal(mint.sent().length, 2);
    await optimizeAgent({ ...input, tool: "claudeCode" });
    assert.deepEqual(
      mint
        .sent()
        .slice(2)
        .map((request) => [request.action, request.itemIDs]),
      [["disk.optimize", ["C1"]]],
    );
    // A tool with nothing to optimize sends no Optimize.
    forget();
    assert.deepEqual(await optimizeAgent({ ...input, tool: "cursor" }), { status: "looked", bytes: 0 });
    assert.equal(mint.sent().filter((request) => request.action === "disk.optimize").length, 1);
  } finally {
    mint.end();
  }
});

test("a refused Optimize says so and leaves the figures as they were", async () => {
  forget();
  const mint = standIn({ "disk.optimize.scan": COPIES, "disk.optimize.present": PRESENT });
  try {
    await assert.rejects(
      optimizeAgent({ cli: mint.cli, tool: "codex", home: HOME, said: () => undefined, verify: trust }),
      /no reply/,
    );
    assert.equal(read.keptLook()!.back.codex.bytes, 500 * MB);
    assert.equal(lookedOffer({ copies: COPIES, at: 1 } as never, HOME).back.codex.bytes, 600 * MB);
  } finally {
    mint.end();
  }
});
