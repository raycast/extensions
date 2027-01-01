// Get Back Space, one press with no view (round 13, 2026-12-04). It takes Optimizable and nothing else (Yukun,
// 2026-12-30: "只拿不删的", then "一起改"): the stand-in would answer a clean, so a clean sent is seen. Each test runs the real command (`src/mint-get-back-space.ts`) against a stand-in mint-cli:
// a script that writes down every request it is sent and answers as the case's Mac would. What is asserted is what was
// sent, in what order, and the toast the person reads; then what Free Disk and Mac Status read after the run.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { register } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BLOCKER_WORDS } from "../src/mint-blocker.ts";
import { runMintSurface } from "../src/mint-cli.ts";
import type { DiskItem, DiskScan, OptimizePresent, OptimizeScan } from "../src/mint-panes.ts";
import { STATUS_WORDS } from "../src/mint-model.ts";
import { WORDS } from "../src/mint-plan.ts";
import * as list from "../src/free-disk-list.ts";

register("./raycast-api-hook.mjs", import.meta.url);
const api = (await import("./raycast-api-stub.mjs")) as unknown as {
  Cache: new (options: { namespace: string }) => { clear: () => void };
  environment: { supportPath: string; entryPointName?: string };
  shown: { toasts: Toasted[]; launches: Array<{ name: string; type: string }>; launchFails: boolean; huds: string[] };
  host: { windowOpen: boolean; latencyMs: number; ended: boolean; screen: Seen[] };
  endCommand: () => void;
  reset: () => void;
};
/** What the person saw: a toast as Raycast drew it, a HUD, or nothing. */
type Seen = {
  kind: "toast" | "hud" | "none";
  style?: string;
  title?: string;
  message?: string;
  primaryAction?: string;
};
// The command names itself in every request, as Raycast's entry point does (`command-name.ts`).
api.environment.entryPointName = "mint-get-back-space";
const store = await import("../src/recent-store.ts");
const command = await import("../src/mint-get-back-space.ts");

type Toasted = {
  states: Array<{ style: string; title: string; message?: string }>;
  primaryAction?: { title: string };
  hidden: boolean;
};
type Sent = Record<string, unknown> & { action: string; itemIDs?: string[]; sessionID?: string };

const GB = 1e9;
const KEPT_KEY = "free-disk:2";
const COPIES_KEY = `${KEPT_KEY}:copies`;
const VERSION = {
  appVersion: "1.2.8",
  capabilities: ["surface.v1", "surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"],
};
const NOT_SENT = ["keepRemoval"];
/** All this press may ask of Mint: reads, looks, and the Optimize. */
const ASKED = [
  "disk.saved",
  "disk.scan",
  "disk.optimize.scan",
  "disk.optimize.present",
  "disk.optimize",
  "access.check",
];

const item = (id: string, path: string, bytes: number, group: string, extra: Partial<DiskItem> = {}): DiskItem => ({
  id,
  label: path.split("/").pop() ?? id,
  path,
  sizeBytes: bytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  ...extra,
});
/** A Mac with Safe to clean (two caches, one Mint blocks now), Yours, and Keep. */
const scanOf = (sessionID: string): DiskScan => ({
  sessionID,
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        item("S1", "/Users/person/Library/Caches/com.app.one", 3 * GB, "rebuildable"),
        item("S2", "/Users/person/Library/Developer/Xcode/DerivedData", 6 * GB, "rebuildable"),
        item("S3", "/Users/person/Library/Caches/com.app.running", 2 * GB, "rebuildable", {
          blockedReason: "In use by an app that is open",
        }),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [item("Y1", "/Users/person/Downloads/Windows11.iso", 7 * GB, "clutter")],
    },
    {
      id: "photos",
      title: "Photos",
      items: [item("K1", "/Users/person/Pictures/Photos Library.photoslibrary", 50 * GB, "personal")],
    },
  ],
});
/** Safe to clean's rows that could go: listed for Free Disk, never sent by this press. */
const SAFE_IDS = ["S1", "S2"];
const copiesOf = (sessionID: string): OptimizeScan => ({
  sessionID,
  includesCompressions: true,
  items: [
    {
      id: "C1",
      path: "/Users/person/Movies/clip copy.mov",
      keeper: "/Users/person/Movies/clip.mov",
      estimatedSavingBytes: 1 * GB,
    },
    { id: "Z1", path: "/Users/person/Documents/old.pages", estimatedSavingBytes: 0.5 * GB, kind: "compression" },
  ],
});
const PRESENT: OptimizePresent = { offeredItemIDs: ["C1", "Z1"], supersededDiskItemIDs: [] };
const CLEANED = {
  cleanedCount: 2,
  failedCount: 0,
  movedToTrashBytes: 0,
  permanentlyDeletedBytes: 9 * GB,
  physicallyReclaimedBytes: 9 * GB,
  blockedCount: 0,
  nextSessionID: "NEXT",
};
const OPTIMIZED = { reclaimedBytes: 1.5 * GB, cancelled: false, failures: [] };
const BACK = "1.5 GB back · nothing deleted";

/** A file Mint left as it was because the week cannot cover it (`Refusal.allowanceExceeded`, `disk.optimize`). */
const WEEK_LEFT = (name: string) => ({ name, reason: "the remaining cleanup allowance cannot cover this file" });

/** One answer of the stand-in: Mint's fields, a refusal in Mint's words, or mint-cli's own failure on stderr. */
type Reply = { data?: Record<string, unknown>; refuse?: string; stderr?: string; exit?: number; sleepMs?: number };

/** A stand-in mint-cli: a node script that writes down each request and answers from the case's replies. */
function standIn(replies: Record<string, Reply>) {
  const dir = mkdtempSync(join(tmpdir(), "mint-get-back-"));
  const path = join(dir, "mint-cli");
  const log = join(dir, "sent.jsonl");
  const answers = join(dir, "replies.json");
  writeFileSync(answers, JSON.stringify(replies));
  writeFileSync(
    path,
    `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs");
const request = JSON.parse(Buffer.from(process.argv[process.argv.indexOf("--request-base64") + 1], "base64").toString("utf8"));
appendFileSync(${JSON.stringify(log)}, JSON.stringify(request) + "\\n");
const reply = JSON.parse(readFileSync(${JSON.stringify(answers)}, "utf8"))[request.action];
const out = (fields) => process.stdout.write(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: request.action, ...fields }));
setTimeout(() => {
  if (!reply) { process.stderr.write("no reply for " + request.action); process.exit(3); }
  if (reply.stderr) { process.stderr.write(reply.stderr); process.exit(reply.exit ?? 5); }
  if (reply.refuse) { out({ ok: false, error: reply.refuse }); process.exitCode = reply.exit ?? 0; }
  else out({ ok: true, ...(reply.data ?? {}) });
}, reply ? (reply.sleepMs ?? 0) : 0);
`,
  );
  chmodSync(path, 0o755);
  return {
    path,
    sent: (): Sent[] =>
      existsSync(log)
        ? readFileSync(log, "utf8")
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line) as Sent)
        : [],
    done: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** A fresh Raycast: nothing kept, no toast, no latch. */
function freshRaycast() {
  new api.Cache({ namespace: "mint-recent" }).clear();
  api.reset();
  rmSync(join(api.environment.supportPath, "get-back-space.lock"), { force: true });
}

/** One press of Get Back Space with this mint-cli; what it sent, and the toasts the person saw. */
async function press(cli: { path: string; sent: () => Sent[] }, resolve?: () => Promise<unknown>) {
  await command.getBackSpace({
    resolve: (resolve ?? (async () => ({ status: "ready", path: cli.path, version: VERSION }))) as never,
    verify: async () => true,
    beatMs: 20,
  });
  const toasts = api.shown.toasts;
  const last = toasts.at(-1);
  return { sent: cli.sent(), toasts, last: last?.states.at(-1), lastToast: last };
}

const actions = (sent: Sent[]) => sent.map((request) => request.action);

/** Every request: none carries Keep's mark, none is a clean, and only Optimizable's ids are ever sent. */
function onlyOptimizable(sent: Sent[]) {
  for (const request of sent) {
    for (const field of NOT_SENT) assert.equal(request[field], undefined, `${request.action} sent ${field}`);
    assert.equal(request.command, "mint-get-back-space");
    assert.ok(ASKED.includes(request.action), `sent ${request.action}`);
    if (request.action !== "disk.optimize") assert.equal(request.itemIDs, undefined, `${request.action} sent ids`);
    for (const id of request.itemIDs ?? []) assert.ok(["C1", "Z1"].includes(id), `${request.action} sent ${id}`);
  }
}

/** Free Disk's kept answer, as a Scan that answered `minutesAgo` would have left it. */
function keepFreeDiskAnswer(minutesAgo: number, withCopies: boolean) {
  const at = Date.now() - minutesAgo * 60_000;
  store.keepRecent(KEPT_KEY, {
    at,
    data: withCopies
      ? { disk: scanOf("KEPT"), copies: copiesOf("KEPT-COPIES"), present: PRESENT }
      : { disk: scanOf("KEPT") },
  });
}

const ALL_GOOD: Record<string, Reply> = {
  "disk.saved": { data: { available: false, itemCount: 0, totalBytes: 0, sections: [] } },
  "disk.scan": { data: scanOf("SCAN") as unknown as Record<string, unknown> },
  "disk.optimize.scan": { data: copiesOf("COPIES") as unknown as Record<string, unknown> },
  "disk.optimize.present": { data: PRESENT },
  "disk.clean": { data: CLEANED },
  "disk.optimize": { data: OPTIMIZED },
  "access.check": { data: { allowed: true, plan: false, remainingCleanupBytes: 5 * GB } },
};

test("fresh: Free Disk's answer Mint still holds is acted on at once, no Scan, and only Optimizable goes", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, last, toasts } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.optimize"]);
    assert.equal(sent[0].sessionID, "KEPT-COPIES");
    assert.deepEqual(sent[0].itemIDs, ["C1", "Z1"]);
    onlyOptimizable(sent);
    // One toast, animated while it runs, then Mint's figures in Free Disk's words.
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].states[0].style, "ANIMATED");
    assert.equal(last?.style, "SUCCESS");
    assert.equal(last?.title, BACK);
  } finally {
    cli.done();
  }
});

test("Mint's last Scan from the last day is acted on; Optimizable, not looked at, is looked at first", async () => {
  freshRaycast();
  const cli = standIn({
    ...ALL_GOOD,
    "disk.saved": {
      data: { available: true, savedAt: new Date(Date.now() - 3 * 3600_000).toISOString(), ...scanOf("SAVED") },
    },
  });
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.saved", "disk.optimize.scan", "disk.optimize.present", "disk.optimize"]);
    assert.equal(sent[2].diskSessionID, "SAVED");
    assert.equal(sent[3].sessionID, "COPIES");
    onlyOptimizable(sent);
    assert.equal(last?.title, BACK);
  } finally {
    cli.done();
  }
});

test("stale: past Mint's 14 minutes and no last Scan, it scans first, both looks at once, then runs", async () => {
  freshRaycast();
  keepFreeDiskAnswer(20, true);
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, toasts, last } = await press(cli);
    const order = actions(sent);
    assert.deepEqual(order.slice(0, 1), ["disk.saved"]);
    assert.deepEqual(new Set(order.slice(1, 3)), new Set(["disk.scan", "disk.optimize.scan"]));
    assert.deepEqual(order.slice(3), ["disk.optimize.present", "disk.optimize"]);
    assert.equal(sent.find((one) => one.action === "disk.optimize.present")?.diskSessionID, "SCAN");
    // Free Disk's page options for the Scan (the Disk page's own).
    assert.equal(sent.find((one) => one.action === "disk.scan")?.includeSimilarPhotos, true);
    onlyOptimizable(sent);
    assert.equal(last?.title, BACK);
    // The toast said each step in Free Disk's words while it went.
    const titles = toasts[0].states.map((state) => state.title);
    assert.ok(titles.includes("Reading Mint's last Scan…"));
    assert.ok(
      titles.some((title) => /^Scanning · \d+% · Optimizable \d+%$/.test(title) || /^Scanning/.test(title)),
      titles.join("\n"),
    );
  } finally {
    cli.done();
  }
});

test("copies not looked at: Free Disk's answer is used, and only Optimizable is looked at before the run", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, false);
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.optimize.scan", "disk.optimize.present", "disk.optimize"]);
    // Kept rows: Mint reads its own last Scan for the copies, as Free Disk does for a kept answer.
    assert.equal(sent[1].diskSessionID, undefined);
    assert.equal(sent[2].sessionID, "COPIES");
    onlyOptimizable(sent);
    assert.equal(last?.style, "SUCCESS");
  } finally {
    cli.done();
  }
});

test("nothing to optimize: said of Optimizable alone, with caches ready or not, and nothing is sent to change", async () => {
  const empty: DiskScan = { sessionID: "SCAN", sections: [scanOf("SCAN").sections[1], scanOf("SCAN").sections[2]] };
  for (const disk of [scanOf("SCAN"), empty]) {
    freshRaycast();
    const cli = standIn({
      ...ALL_GOOD,
      "disk.scan": { data: disk as unknown as Record<string, unknown> },
      "disk.optimize.scan": { data: { sessionID: "COPIES", includesCompressions: true, items: [] } },
      "disk.optimize.present": { data: { offeredItemIDs: [], supersededDiskItemIDs: [] } },
    });
    try {
      const { sent, last } = await press(cli);
      onlyOptimizable(sent);
      assert.ok(!actions(sent).includes("disk.optimize"), actions(sent).join());
      assert.equal(last?.title, "Nothing to optimize right now");
      assert.equal(last?.style, "SUCCESS");
    } finally {
      cli.done();
    }
  }
});

test("a look at Optimizable that fails is never called nothing: Mint's words say why, and no cache goes instead", async () => {
  freshRaycast();
  const cli = standIn({
    ...ALL_GOOD,
    "disk.optimize.scan": { refuse: "Mint could not read this folder." },
  });
  try {
    const { sent, last } = await press(cli);
    onlyOptimizable(sent);
    assert.ok(!actions(sent).includes("disk.optimize"));
    assert.equal(last?.title, "Mint could not finish");
    assert.equal(last?.message, "Mint could not read this folder.");
  } finally {
    cli.done();
  }
});

test("free week used: Mint refuses the Optimize for the week; nothing more is sent, and the week's words say when", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.optimize": { refuse: "The free plan's weekly allowance is used up." },
    "access.check": { data: { allowed: false, plan: false, remainingCleanupBytes: 0 } },
  });
  try {
    const { sent, last, lastToast } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.optimize", "access.check"]);
    assert.equal(last?.style, "FAILURE");
    assert.equal(last?.title, WORDS.reason);
    assert.equal(last?.message, WORDS.reset);
    assert.equal(lastToast?.primaryAction?.title, "Open Mint");
  } finally {
    cli.done();
  }
});

test("free week runs out during the Optimize: what came back, and the week's words", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.optimize": { data: { reclaimedBytes: 0.5 * GB, cancelled: false, failures: [WEEK_LEFT("clip copy.mov")] } },
    "access.check": { data: { allowed: true, plan: false, remainingCleanupBytes: 0.1 * GB } },
  });
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.optimize", "access.check"]);
    assert.equal(last?.title, "500 MB back · nothing deleted");
    assert.equal(last?.message, `${WORDS.reason} · ${WORDS.reset}`);
  } finally {
    cli.done();
  }
});

test("files Mint left as they were: what came back and why; when none came back, never called nothing to optimize", async () => {
  const left = [{ name: "clip copy.mov", reason: "the file is in use" }];
  for (const [bytes, title] of [
    [0.5 * GB, "500 MB back · nothing deleted"],
    [0, "Mint could not finish"],
  ] as const) {
    freshRaycast();
    keepFreeDiskAnswer(5, true);
    const cli = standIn({
      ...ALL_GOOD,
      "disk.optimize": { data: { reclaimedBytes: bytes, cancelled: false, failures: left } },
    });
    try {
      const { sent, last } = await press(cli);
      onlyOptimizable(sent);
      assert.equal(last?.style, "FAILURE");
      assert.equal(last?.title, title);
      assert.equal(last?.message, "1 file left as it was: the file is in use");
    } finally {
      cli.done();
    }
  }
});

test("Mint refuses the Optimize: Mint's words, and nothing sent in its place", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.optimize": { refuse: "Scan again. Mint's answer about these copies has expired." },
  });
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.optimize", "access.check"]);
    assert.equal(last?.style, "FAILURE");
    assert.equal(last?.title, "Mint could not finish");
    assert.equal(last?.message, "Scan again. Mint's answer about these copies has expired.");
  } finally {
    cli.done();
  }
});

test("busy: mint-cli could not finish checking Mint; its approved words, and no retry", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({ ...ALL_GOOD, "disk.optimize": { stderr: STATUS_WORDS.busy, exit: 5 } });
  try {
    const { sent, last } = await press(cli);
    // The Optimize once, the week asked once, nothing sent again.
    assert.deepEqual(actions(sent), ["disk.optimize", "access.check"]);
    assert.equal(last?.title, "Mint didn't answer in time");
    assert.equal(last?.message, STATUS_WORDS.busy);
  } finally {
    cli.done();
  }
});

test("a request that runs out of time says Mint did not answer in time, with the approved line", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mint-get-back-slow-"));
  const path = join(dir, "mint-cli");
  writeFileSync(path, "#!/bin/sh\nsleep 5\n");
  chmodSync(path, 0o755);
  try {
    const error = await runMintSurface(path, { action: "disk.saved" }, 200, undefined, async () => true).then(
      () => undefined,
      (failure: unknown) => failure,
    );
    assert.deepEqual(command.failureWords(error), {
      style: "FAILURE",
      title: "Mint didn't answer in time",
      message: STATUS_WORDS.busy,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("one run at a time: a second press while one runs says so and sends nothing", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn(ALL_GOOD);
  try {
    // The first press holds the latch while it runs; the second comes in meanwhile.
    const first = command.getBackSpace({
      resolve: async () => ({ status: "ready", path: cli.path, version: VERSION }) as never,
      verify: async () => true,
      beatMs: 20,
    });
    const second = command.getBackSpace({
      resolve: async () => ({ status: "ready", path: cli.path, version: VERSION }) as never,
      verify: async () => true,
      beatMs: 20,
    });
    await Promise.all([first, second]);
    const sent = cli.sent();
    assert.deepEqual(actions(sent), ["disk.optimize"]);
    const said = api.shown.toasts.map((toast) => toast.states.at(-1)?.title);
    assert.ok(said.includes("Already on its way back"), said.join("\n"));
    // Once the first has let go, the next press runs again.
    assert.ok(!existsSync(join(api.environment.supportPath, "get-back-space.lock")));
  } finally {
    cli.done();
  }
});

test("a clean Free Disk started still runs: Get Back Space says it is on its way and sends nothing", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  store.keepDiskRun({
    token: "FREE-DISK",
    key: "safeToClean",
    verb: "Deleting",
    rows: [{ id: "S1", path: "/Users/person/Library/Caches/com.app.one", bytes: 3 * GB }],
    permanent: true,
    startedAt: Date.now() - 5_000,
    answerFile: store.runAnswerFile("FREE-DISK"),
    sessionID: "KEPT",
    pid: process.pid,
  });
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(sent, []);
    assert.equal(last?.title, "Already on its way back");
  } finally {
    cli.done();
    store.forgetDiskRun(store.readDiskRun()!);
  }
});

test("Mint missing, refused or too old: Free Disk opens on its page for it; its words when that cannot open", async () => {
  for (const status of ["not-found", "untrusted", "other-edition", "incompatible"] as const) {
    freshRaycast();
    const cli = standIn(ALL_GOOD);
    try {
      const { sent } = await press(cli, async () => ({ status }));
      assert.deepEqual(sent, []);
      assert.deepEqual(api.shown.launches, [{ name: "mint-scan", type: "userInitiated" }], status);
      api.reset();
      api.shown.launchFails = true;
      const again = await press(cli, async () => ({ status }));
      assert.equal(again.last?.title, "Mint could not finish");
      assert.equal(
        again.last?.message,
        status === "incompatible"
          ? "Mint needs an update for this. Open Mac Status in Raycast and press ↵: Raycast updates Mint, then ask again."
          : BLOCKER_WORDS[status],
      );
    } finally {
      cli.done();
    }
  }
  freshRaycast();
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, last } = await press(cli, async () => ({ status: "slow" }));
    assert.deepEqual(sent, []);
    assert.equal(last?.title, "Mint didn't answer in time");
    assert.equal(last?.message, STATUS_WORDS.busy);
  } finally {
    cli.done();
  }
});

test("after the run: Free Disk and Mac Status read what is left, Yours never in the total, Optimizable not counted", async () => {
  freshRaycast();
  keepFreeDiskAnswer(20, true);
  const cli = standIn(ALL_GOOD);
  try {
    await press(cli);
  } finally {
    cli.done();
  }
  const now = Date.now();
  // Free Disk's next opening: the Scan this press made, whole (an Optimize removes no file), with its own session.
  const kept = list.keptOnOpen(store.readRecent(KEPT_KEY), store.lastRunEnded(), undefined, now);
  assert.ok(kept, "Free Disk lists the Scan the press left");
  const ids = kept.data.disk.sections.flatMap((section) => section.items.map((one) => one.id));
  assert.deepEqual(ids.sort(), ["K1", ...SAFE_IDS, "S3", "Y1"]);
  assert.equal(kept.data.disk.sessionID, "SCAN");
  // The copies were spent by the Optimize: neither screen counts Optimizable from them (`copiesSpent`).
  assert.equal(kept.data.copies, undefined);
  assert.equal(store.readRecent(COPIES_KEY), undefined);
  assert.equal(list.keptCopies({ kept, alone: undefined, now }), undefined);
  // Mac Status's Safe to clean figure: its three caches, all still there, and never Yours (7 GB) or Keep.
  assert.equal(list.freeDiskFigures(kept, true)?.safeToCleanBytes, 11 * GB);
  // No clean was started: nothing for the next opening to follow.
  assert.equal(store.readDiskRun(), undefined);
});

test("no clean is ever sent, whichever answer it acts on, though caches are ready", async () => {
  const saved = { available: true, savedAt: new Date(Date.now() - 3 * 3600_000).toISOString(), ...scanOf("SAVED") };
  const cases: Array<[string, () => void, Record<string, Reply>]> = [
    ["kept", () => keepFreeDiskAnswer(5, true), ALL_GOOD],
    ["Mint's last Scan", () => undefined, { ...ALL_GOOD, "disk.saved": { data: saved } }],
    ["a Scan of its own", () => undefined, ALL_GOOD],
  ];
  for (const [name, prepare, replies] of cases) {
    freshRaycast();
    prepare();
    const cli = standIn(replies);
    try {
      const { sent, last } = await press(cli);
      onlyOptimizable(sent);
      assert.deepEqual(
        sent.filter((request) => request.action === "disk.optimize").map((request) => request.itemIDs),
        [["C1", "Z1"]],
        name,
      );
      assert.equal(last?.style, "SUCCESS", name);
      assert.equal(last?.title, BACK, name);
    } finally {
      cli.done();
    }
  }
  // And nothing in the command's own source can send one.
  const source = readFileSync(new URL("../src/mint-get-back-space.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /disk\.clean|sendClean|permanent/);
});

test("which rows one press takes: Optimizable's, as Free Disk ticks them at the start, and none without a look", () => {
  const part = command.planOf({ disk: scanOf("S"), copies: copiesOf("C"), present: PRESENT }, true);
  assert.deepEqual(
    [part?.key, part?.how, part?.entries.flatMap((entry) => entry.ids).sort()],
    ["optimizable", "optimize", ["C1", "Z1"]],
  );
  assert.equal(command.planOf({ disk: scanOf("S") }, true), undefined);
});

test("a clean is settled once: a second Free Disk following it keeps what the first settle left", async () => {
  freshRaycast();
  const steps = await import("../src/free-disk-steps.ts");
  keepFreeDiskAnswer(5, false);
  const run = {
    token: "FIRST",
    key: "safeToClean" as const,
    verb: "Deleting",
    rows: SAFE_IDS.map((id) => ({
      id,
      path: scanOf("KEPT").sections[0].items.find((one) => one.id === id)!.path,
      bytes: GB,
    })),
    permanent: true,
    startedAt: Date.now() - 5_000,
    answerFile: store.runAnswerFile("FIRST"),
    sessionID: "KEPT",
  };
  store.keepDiskRun(run);
  // The one that sent it has Mint's answer and settles: the kept answer loses the two rows, with Mint's next session.
  steps.settleOnce(run, () => ({ phase: "ended", answer: CLEANED }));
  const pruned = store.readRecent<{ disk: DiskScan }>(KEPT_KEY);
  assert.deepEqual(
    pruned?.data.disk.sections[0].items.map((one) => one.id),
    ["S3"],
  );
  // The other, open meanwhile, sees the run's file gone (a lost answer) and settles too: nothing changes.
  steps.settleOnce(run, () => ({ phase: "lost" }));
  assert.deepEqual(store.readRecent(KEPT_KEY), pruned);
});

// Round 15, VM walk 6 F2 and F3 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/REPORT.md`). F2: with 19.2 MB of the
// free week left, "Deleting · 0 of 21 · 17.8 GB · 33%", then the toast went with no words; nothing was removed. F3: Esc
// right after ↵, the clean finished, and no Raycast message was ever seen. Each case runs the real command against a
// stand-in mint-cli giving Mint 1.2.7's and 1.2.8's own answers, through the stub's model of how Raycast 2.13.1 sends a
// toast and ends a command with no view (`raycast-api-stub.mjs`, `host`); what is asserted is what the person saw last.

/** Mint 1.2.7's and 1.2.8's words when the week is used (`DirectTrialCopy.accessNotice`, English), exit 3. */
const WEEK_NOTICE =
  "This week’s free cleanup is used up. It resets next week. To clean more now, choose a plan in Mint.";
/**
 * `disk.optimize` when the week is used: `RaycastSurfaceCommand.perform` refuses before anything runs
 * (`DirectAccessPolicy.allowsSurfaceAction`, `failure(…, accessRequiredNotice, code: 3)`), the same at `v1.2.7`
 * and `origin/integrate/1.2.8`; access.check then says `allowed` false.
 */
const WEEK_USED: Record<string, Reply> = {
  ...ALL_GOOD,
  "disk.optimize": { refuse: WEEK_NOTICE, exit: 3 },
  "access.check": { data: { allowed: false, plan: false, remainingCleanupBytes: 0 } },
};
/**
 * `disk.optimize` when the week cannot cover any file (19,244,204 B left, the walk's figure): the gate lets it in
 * (`isAllowed` while some is left), and every file is left as it was with the week's reason (`NativeDiskAction`).
 */
const WEEK_SHORT: Record<string, Reply> = {
  ...ALL_GOOD,
  "disk.optimize": {
    data: {
      sharedFiles: 0,
      compressedFiles: 0,
      reclaimedBytes: 0,
      cancelled: false,
      failures: [WEEK_LEFT("clip copy.mov"), WEEK_LEFT("old.pages")],
    },
  },
  "access.check": { data: { allowed: true, plan: false, remainingCleanupBytes: 19_244_204 } },
};

/**
 * One press as Raycast runs it: the window open or closed (Esc right after ↵), each request to Raycast answered after
 * a few milliseconds, and the command ended once its function returned (a command with no view).
 */
async function pressToEnd(
  cli: { path: string; sent: () => Sent[] },
  window: "open" | "closed",
  resolve?: () => Promise<unknown>,
) {
  api.host.windowOpen = window === "open";
  api.host.latencyMs = 5;
  await command.getBackSpace({
    resolve: (resolve ?? (async () => ({ status: "ready", path: cli.path, version: VERSION }))) as never,
    verify: async () => true,
    beatMs: 20,
  });
  await new Promise((done) => setImmediate(done));
  api.endCommand();
  return { sent: cli.sent(), seen: api.host.screen.at(-1), screen: [...api.host.screen] };
}

/** The endings, each with the stand-in's answers and what the person must see last: its title, words and action. */
const ENDINGS: Array<{
  name: string;
  setup: () => Record<string, Reply>;
  title: string;
  message?: string;
  style: string;
  action?: string;
  sent?: string[];
}> = [
  {
    name: "done",
    setup: () => (keepFreeDiskAnswer(5, true), ALL_GOOD),
    title: BACK,
    style: "SUCCESS",
    sent: ["disk.optimize"],
  },
  {
    name: "nothing to get back",
    setup: () => ({
      ...ALL_GOOD,
      "disk.optimize.scan": { data: { sessionID: "COPIES", includesCompressions: true, items: [] } },
      "disk.optimize.present": { data: { offeredItemIDs: [], supersededDiskItemIDs: [] } },
    }),
    title: "Nothing to optimize right now",
    style: "SUCCESS",
  },
  {
    name: "week used (1.2.7 and 1.2.8: refused, exit 3)",
    setup: () => (keepFreeDiskAnswer(5, true), WEEK_USED),
    title: WORDS.reason,
    message: WORDS.reset,
    style: "FAILURE",
    action: "Open Mint",
    sent: ["disk.optimize", "access.check"],
  },
  {
    name: "week runs out before the files (every file left as it was)",
    setup: () => (keepFreeDiskAnswer(5, true), WEEK_SHORT),
    title: WORDS.reason,
    message: WORDS.reset,
    style: "FAILURE",
    action: "Open Mint",
    sent: ["disk.optimize", "access.check"],
  },
  {
    name: "busy (mint-cli could not finish checking Mint)",
    setup: () => (
      keepFreeDiskAnswer(5, true),
      { ...ALL_GOOD, "disk.optimize": { stderr: STATUS_WORDS.busy, exit: 5 } }
    ),
    title: "Mint didn't answer in time",
    message: STATUS_WORDS.busy,
    style: "FAILURE",
  },
  {
    name: "failed (Mint's own words)",
    setup: () => (
      keepFreeDiskAnswer(5, true),
      {
        ...ALL_GOOD,
        "disk.optimize": { refuse: "Mint could not read this folder." },
        "access.check": ALL_GOOD["access.check"],
      }
    ),
    title: "Mint could not finish",
    message: "Mint could not read this folder.",
    style: "FAILURE",
  },
];

for (const window of ["open", "closed"] as const) {
  for (const ending of ENDINGS) {
    test(`F2/F3, window ${window}: ${ending.name}: the ending is what the person sees last`, async () => {
      freshRaycast();
      const cli = standIn(ending.setup());
      try {
        const { sent, seen, screen } = await pressToEnd(cli, window);
        const said = JSON.stringify(screen.slice(-3));
        if (ending.sent) assert.deepEqual(actions(sent), ending.sent);
        onlyOptimizable(sent);
        if (window === "open") {
          // The toast stays, with the ending's words and its action.
          assert.equal(seen?.kind, "toast", said);
          assert.equal(seen?.style, ending.style, said);
          assert.equal(seen?.title, ending.title, said);
          assert.equal(seen?.message, ending.message, said);
          assert.equal(seen?.primaryAction, ending.action, said);
        } else {
          // Raycast's HUD with the ending's title: nothing of the run was seen before it.
          assert.deepEqual(seen, { kind: "hud", title: ending.title }, said);
          assert.equal(screen.length, 1, said);
        }
        // No Raycast HUD the command asked for (it would close Raycast's window), and one toast.
        assert.deepEqual(api.shown.huds, []);
        assert.equal(api.shown.toasts.length, 1);
      } finally {
        cli.done();
      }
    });
  }
}

test("F3: a second press while one runs: its words are seen with the window closed (walk H3)", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({ ...ALL_GOOD, "disk.optimize": { data: OPTIMIZED, sleepMs: 400 } });
  try {
    api.host.windowOpen = false;
    api.host.latencyMs = 5;
    const first = command.getBackSpace({
      resolve: (async () => ({ status: "ready", path: cli.path, version: VERSION })) as never,
      verify: async () => true,
      beatMs: 20,
    });
    await new Promise((done) => setTimeout(done, 150));
    await command.getBackSpace({
      resolve: (async () => ({ status: "ready", path: cli.path, version: VERSION })) as never,
      verify: async () => true,
    });
    assert.deepEqual(api.host.screen.at(-1), { kind: "hud", title: "Already on its way back" });
    await first;
    assert.deepEqual(api.host.screen.at(-1), { kind: "hud", title: BACK });
  } finally {
    cli.done();
  }
});

test("F2: while it runs, the toast says how far, never a size the free week may not cover", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({ ...WEEK_SHORT, "disk.optimize": { ...WEEK_SHORT["disk.optimize"], sleepMs: 300 } });
  try {
    const { screen } = await pressToEnd(cli, "open");
    const running = screen.filter((one) => one.kind === "toast" && one.title?.startsWith("Optimizing · "));
    assert.ok(running.length > 0, JSON.stringify(screen));
    for (const one of running) {
      assert.match(one.title!, /^Optimizing · 0 of 2$/);
      // Each change is its own request: the title can reach the screen before its line does.
      if (one.message !== undefined) assert.match(one.message, /^\d+%$/, `"${one.message}" names a size`);
    }
    assert.ok(
      running.some((one) => one.message !== undefined),
      JSON.stringify(running),
    );
  } finally {
    cli.done();
  }
});

test("the walk of 12-31: a press answers how it ended, and each AI tool's amount follows the look and the run", async () => {
  const { keptLook } = await import("../src/agents-read.ts");
  const { optimizableLeft } = await import("../src/recent-store.ts");
  const codex = (name: string) => join(homedir(), ".codex", "sessions", name);
  const item = (id: string, gb: number) => ({
    id,
    path: codex(id),
    estimatedSavingBytes: gb * GB,
    kind: "compression",
  });
  const looked = {
    "disk.optimize.scan": {
      data: { sessionID: "COPIES", includesCompressions: true, items: [item("A", 1), item("B", 3)] },
    },
    "disk.optimize.present": { data: { offeredItemIDs: ["A", "B"], supersededDiskItemIDs: [] } },
  };
  const ends: Array<[string, Record<string, Reply>, object | undefined, number]> = [
    [
      "all of it",
      { "disk.optimize": { data: { ...OPTIMIZED, reclaimedBytes: 4 * GB } } },
      { bytes: 4 * GB, left: 0, held: false },
      0,
    ],
    [
      "the week held the larger file",
      {
        "disk.optimize": { data: { reclaimedBytes: 1 * GB, cancelled: false, failures: [WEEK_LEFT("B")] } },
        "access.check": { data: { allowed: true, plan: false, remainingCleanupBytes: 1000 } },
      },
      { bytes: 1 * GB, left: 3 * GB, held: true },
      3 * GB,
    ],
    [
      "the week refused it",
      { "disk.optimize": WEEK_USED["disk.optimize"], "access.check": WEEK_USED["access.check"] },
      { bytes: 0, left: 4 * GB, held: true },
      4 * GB,
    ],
    ["it failed", { "disk.optimize": { refuse: "Mint could not read this folder." } }, undefined, 4 * GB],
  ];
  for (const [name, replies, expected, left] of ends) {
    freshRaycast();
    new api.Cache({ namespace: "mint-agents" }).clear();
    const cli = standIn({ ...ALL_GOOD, ...looked, ...replies });
    try {
      const end = await command.getBackSpace({
        resolve: (async () => ({ status: "ready", path: cli.path, version: VERSION })) as never,
        verify: async () => true,
        beatMs: 20,
      });
      const { at, ...rest } = end ?? { at: Date.now() };
      assert.deepEqual(end && rest, expected, name);
      assert.ok(Date.now() - at < 60_000, name);
      assert.equal(keptLook()?.back.codex?.bytes ?? 0, left, `${name}: Codex's amount`);
      // What Free Disk, Mac Status and Mint Insights say is left, opened next (2027-01-01: "—" on all three).
      assert.equal(optimizableLeft()?.bytes ?? 0, left, `${name}: what is left`);
    } finally {
      cli.done();
    }
  }
});
