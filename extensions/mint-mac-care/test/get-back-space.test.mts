// Round 13, part 2 (Yukun, 2026-12-04: "一个就是只是清理这个 safe to clean 和 optimizable…Yes, both now"): Get Back Space,
// one press with no view. Each test runs the real command (`src/mint-get-back-space.ts`) against a stand-in mint-cli:
// a script that writes down every request it is sent and answers as the case's Mac would. What is asserted is what was
// sent, in what order, and the toast the person reads; then what Free Disk and Mac Status read after the run.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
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
type Seen = { kind: "toast" | "hud" | "none"; style?: string; title?: string; message?: string; primaryAction?: string };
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
const SAFE_IDS = ["S1", "S2"];
const NEVER_IDS = ["S3", "Y1", "K1"];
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

/** Every request: none carries Keep's mark; each clean and Optimize sends only Safe to clean's or Optimizable's ids. */
function onlyTheTwoGroups(sent: Sent[]) {
  for (const request of sent) {
    for (const field of NOT_SENT) assert.equal(request[field], undefined, `${request.action} sent ${field}`);
    assert.equal(request.command, "mint-get-back-space");
    if (request.action === "disk.clean") {
      assert.equal(request.permanent, true);
      assert.equal(request.confirmed, true);
      for (const id of request.itemIDs ?? []) assert.ok(SAFE_IDS.includes(id), `disk.clean sent ${id}`);
    }
    if (request.action === "disk.optimize") {
      for (const id of request.itemIDs ?? []) assert.ok(["C1", "Z1"].includes(id), `disk.optimize sent ${id}`);
    }
    for (const id of request.itemIDs ?? []) assert.ok(!NEVER_IDS.includes(id), `${request.action} sent ${id}`);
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

test("fresh: Free Disk's answer Mint still holds is acted on at once, no Scan; the clean, then the Optimize", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn(ALL_GOOD);
  try {
    const { sent, last, toasts } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.clean", "disk.optimize"]);
    assert.equal(sent[0].sessionID, "KEPT");
    assert.deepEqual([...(sent[0].itemIDs ?? [])].sort(), SAFE_IDS);
    assert.equal(sent[1].sessionID, "KEPT-COPIES");
    assert.deepEqual(sent[1].itemIDs, ["C1", "Z1"]);
    onlyTheTwoGroups(sent);
    // One toast, animated while it runs, then Mint's figures in Free Disk's words.
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].states[0].style, "ANIMATED");
    assert.equal(last?.style, "SUCCESS");
    assert.equal(last?.title, "9.0 GB freed · 1.5 GB back · nothing deleted");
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
    assert.deepEqual(actions(sent), [
      "disk.saved",
      "disk.optimize.scan",
      "disk.optimize.present",
      "disk.clean",
      "disk.optimize",
    ]);
    assert.equal(sent[2].diskSessionID, "SAVED");
    assert.equal(sent[3].sessionID, "SAVED");
    assert.equal(sent[4].sessionID, "COPIES");
    onlyTheTwoGroups(sent);
    assert.equal(last?.title, "9.0 GB freed · 1.5 GB back · nothing deleted");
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
    assert.deepEqual(order.slice(3), ["disk.optimize.present", "disk.clean", "disk.optimize"]);
    assert.equal(sent.find((one) => one.action === "disk.clean")?.sessionID, "SCAN");
    assert.equal(sent.find((one) => one.action === "disk.optimize.present")?.diskSessionID, "SCAN");
    // Free Disk's page options for the Scan (the Disk page's own).
    assert.equal(sent.find((one) => one.action === "disk.scan")?.includeSimilarPhotos, true);
    onlyTheTwoGroups(sent);
    assert.equal(last?.title, "9.0 GB freed · 1.5 GB back · nothing deleted");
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
    assert.deepEqual(actions(sent), ["disk.optimize.scan", "disk.optimize.present", "disk.clean", "disk.optimize"]);
    // Kept rows: Mint reads its own last Scan for the copies, as Free Disk does for a kept answer.
    assert.equal(sent[1].diskSessionID, undefined);
    assert.equal(sent[2].sessionID, "KEPT");
    onlyTheTwoGroups(sent);
    assert.equal(last?.style, "SUCCESS");
  } finally {
    cli.done();
  }
});

test("nothing to get back: Safe to clean and Optimizable looked at and empty; nothing is sent to remove", async () => {
  freshRaycast();
  const empty: DiskScan = { sessionID: "SCAN", sections: [scanOf("SCAN").sections[1], scanOf("SCAN").sections[2]] };
  const cli = standIn({
    ...ALL_GOOD,
    "disk.scan": { data: empty as unknown as Record<string, unknown> },
    "disk.optimize.scan": { data: { sessionID: "COPIES", includesCompressions: true, items: [] } },
    "disk.optimize.present": { data: { offeredItemIDs: [], supersededDiskItemIDs: [] } },
  });
  try {
    const { sent, last } = await press(cli);
    assert.ok(!actions(sent).includes("disk.clean") && !actions(sent).includes("disk.optimize"), actions(sent).join());
    assert.equal(last?.title, "Nothing to free at this Scan");
    assert.equal(last?.style, "SUCCESS");
  } finally {
    cli.done();
  }
});

test("a look at copies that fails is never called nothing to free: Mint's words say why", async () => {
  freshRaycast();
  const empty: DiskScan = { sessionID: "SCAN", sections: [scanOf("SCAN").sections[1]] };
  const cli = standIn({
    ...ALL_GOOD,
    "disk.scan": { data: empty as unknown as Record<string, unknown> },
    "disk.optimize.scan": { refuse: "Mint could not read this folder." },
  });
  try {
    const { sent, last } = await press(cli);
    assert.ok(!actions(sent).includes("disk.clean"));
    assert.equal(last?.title, "Mint could not finish");
    assert.equal(last?.message, "Mint could not read this folder.");
  } finally {
    cli.done();
  }
});

test("free week used: Mint refuses the clean for the week; nothing more is sent, and the week's words say when", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.clean": { refuse: "The free plan's weekly allowance is used up." },
    "access.check": { data: { allowed: false, plan: false, remainingCleanupBytes: 0 } },
  });
  try {
    const { sent, last, lastToast } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.clean", "access.check"]);
    assert.equal(last?.style, "FAILURE");
    assert.equal(last?.title, WORDS.reason);
    assert.equal(last?.message, WORDS.reset);
    assert.equal(lastToast?.primaryAction?.title, "Open Mint");
  } finally {
    cli.done();
  }
});

test("free week runs out during the clean: what came back, the week's words, and no Optimize after it", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.clean": {
      data: {
        ...CLEANED,
        cleanedCount: 1,
        permanentlyDeletedBytes: 1 * GB,
        physicallyReclaimedBytes: 1 * GB,
        blockedCount: 1,
        blockedBytes: 6 * GB,
      },
    },
  });
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.clean"]);
    assert.equal(last?.title, "1.0 GB freed");
    assert.equal(last?.message, `${WORDS.reason} · ${WORDS.reset}`);
  } finally {
    cli.done();
  }
});

test("one part done, the other failed: what came back, and Mint's words for the part that did not", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({
    ...ALL_GOOD,
    "disk.optimize": { refuse: "Scan again. Mint's answer about these copies has expired." },
  });
  try {
    const { sent, last } = await press(cli);
    assert.deepEqual(actions(sent), ["disk.clean", "disk.optimize", "access.check"]);
    assert.equal(last?.style, "FAILURE");
    assert.equal(last?.title, "Mint could not finish");
    assert.equal(last?.message, "9.0 GB freed · Scan again. Mint's answer about these copies has expired.");
  } finally {
    cli.done();
  }
});

test("busy: mint-cli could not finish checking Mint; its approved words, and no retry", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({ ...ALL_GOOD, "disk.clean": { stderr: STATUS_WORDS.busy, exit: 5 } });
  try {
    const { sent, last } = await press(cli);
    // The clean once, the week asked once, nothing sent again.
    assert.equal(actions(sent).filter((action) => action === "disk.clean").length, 1);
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
  const cli = standIn({ ...ALL_GOOD, "disk.clean": { data: CLEANED, sleepMs: 0 } });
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
    assert.equal(actions(sent).filter((action) => action === "disk.clean").length, 1);
    assert.equal(actions(sent).filter((action) => action === "disk.optimize").length, 1);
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
  // Free Disk's next opening: the Scan this press made, less what went, acted on with Mint's next session.
  const kept = list.keptOnOpen(store.readRecent(KEPT_KEY), store.lastRunEnded(), undefined, now);
  assert.ok(kept, "Free Disk lists the Scan the press left");
  const ids = kept.data.disk.sections.flatMap((section) => section.items.map((one) => one.id));
  assert.deepEqual(ids.sort(), ["K1", "S3", "Y1"]);
  assert.equal(kept.data.disk.sessionID, "NEXT");
  // The copies were spent by the Optimize: neither screen counts Optimizable from them (`copiesSpent`).
  assert.equal(kept.data.copies, undefined);
  assert.equal(store.readRecent(COPIES_KEY), undefined);
  assert.equal(list.keptCopies({ kept, alone: undefined, now }), undefined);
  // Mac Status's Safe to clean figure: the row Mint blocked, and never Yours (7 GB) or Keep.
  assert.equal(list.freeDiskFigures(kept, true)?.safeToCleanBytes, 2 * GB);
  // The run is settled once: nothing for the next opening to follow.
  assert.equal(store.readDiskRun(), undefined);
  assert.ok(store.lastRunEnded()! >= now - 60_000);
});

test("which rows one press takes: Free Disk's ticks at the start, Safe to clean and Optimizable only", () => {
  const parts = command.planOf({ disk: scanOf("S"), copies: copiesOf("C"), present: PRESENT }, true);
  assert.deepEqual(
    parts.map((part) => [part.key, part.how, part.entries.flatMap((entry) => entry.ids).sort()]),
    [
      ["safeToClean", "clean", SAFE_IDS],
      ["optimizable", "optimize", ["C1", "Z1"]],
    ],
  );
});

test("a clean is settled once: Free Disk following it after Get Back Space settled it keeps what the first settle left", async () => {
  freshRaycast();
  const steps = await import("../src/free-disk-steps.ts");
  keepFreeDiskAnswer(5, false);
  const run = {
    token: "GET-BACK",
    key: "safeToClean" as const,
    verb: "Deleting",
    rows: SAFE_IDS.map((id) => ({
      id,
      path: scanOf("KEPT").sections[0].items.find((one) => one.id === id)!.path,
      bytes: GB,
    })),
    permanent: true,
    startedAt: Date.now() - 5_000,
    answerFile: store.runAnswerFile("GET-BACK"),
    sessionID: "KEPT",
  };
  store.keepDiskRun(run);
  // Get Back Space has Mint's answer and settles: the kept answer loses the two rows, with Mint's next session.
  steps.settleOnce(run, () => ({ phase: "ended", answer: CLEANED }));
  const pruned = store.readRecent<{ disk: DiskScan }>(KEPT_KEY);
  assert.deepEqual(
    pruned?.data.disk.sections[0].items.map((one) => one.id),
    ["S3"],
  );
  // Free Disk, open meanwhile, sees the run's file gone (a lost answer) and settles too: nothing changes.
  steps.settleOnce(run, () => ({ phase: "lost" }));
  assert.deepEqual(store.readRecent(KEPT_KEY), pruned);
});

// Round 15, VM walk 6 F2 and F3 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/REPORT.md`). F2: with 19.2 MB of the
// free week left, "Deleting · 0 of 21 · 17.8 GB · 33%", then the toast went with no words; nothing was removed. F3: Esc
// right after ↵, the clean finished, and no Raycast message was ever seen. Each case runs the real command against a
// stand-in mint-cli giving Mint 1.2.7's and 1.2.8's own answers, through the stub's model of how Raycast 2.13.1 sends a
// toast and ends a command with no view (`raycast-api-stub.mjs`, `host`); what is asserted is what the person saw last.

/** Mint 1.2.7's and 1.2.8's words when the week is used (`DirectTrialCopy.accessNotice`, English), exit 3. */
const WEEK_NOTICE = "This week’s free cleanup is used up. It resets next week. To clean more now, choose a plan in Mint.";
/**
 * `disk.clean` when the week is used: `RaycastSurfaceCommand.perform` refuses before anything runs
 * (`DirectAccessPolicy.allowsSurfaceAction`, `failure(…, accessRequiredNotice, code: 3)`), the same at `v1.2.7`
 * and `origin/integrate/1.2.8`; access.check then says `allowed` false.
 */
const WEEK_USED: Record<string, Reply> = {
  ...ALL_GOOD,
  "disk.clean": { refuse: WEEK_NOTICE, exit: 3 },
  "access.check": { data: { allowed: false, plan: false, remainingCleanupBytes: 0 } },
};
/**
 * `disk.clean` when the week runs out before the rows (the walk: 19,244,204 B left for 21 rows of 17.8 GB): the gate
 * lets it in (`isAllowed` while some is left), `CleanupAllowance.reserve` blocks every row it cannot cover, and the
 * answer is the receipt's fields with every row blocked (`cleanDisk`, the same keys at `v1.2.7` and 1.2.8).
 */
const WEEK_SHORT: Record<string, Reply> = {
  ...ALL_GOOD,
  "disk.clean": {
    data: {
      nextSessionID: "NEXT",
      batchIds: [],
      undoAvailable: false,
      undoUnavailableCount: 0,
      cleanedCount: 0,
      failedCount: 0,
      keptCount: 0,
      changedCount: 0,
      alreadyGoneCount: 0,
      inKeepCount: 0,
      processedBytes: 0,
      physicallyReclaimedBytes: 0,
      movedToTrashBytes: 0,
      permanentlyDeletedBytes: 0,
      blockedCount: 2,
      blockedBytes: 9 * GB,
      movedToTrash: false,
      permanentlyDeleted: false,
      notice: null,
      failures: [],
    },
  },
  "access.check": { data: { allowed: true, plan: false, remainingCleanupBytes: 19_244_204 } },
};

/**
 * One press as Raycast runs it: the window open or closed (Esc right after ↵), each request to Raycast answered after
 * a few milliseconds, and the command ended once its function returned (a command with no view).
 */
async function pressToEnd(cli: { path: string; sent: () => Sent[] }, window: "open" | "closed", resolve?: () => Promise<unknown>) {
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
    title: "9.0 GB freed · 1.5 GB back · nothing deleted",
    style: "SUCCESS",
    sent: ["disk.clean", "disk.optimize"],
  },
  {
    name: "nothing to get back",
    setup: () => ({
      ...ALL_GOOD,
      "disk.scan": {
        data: { sessionID: "SCAN", sections: [scanOf("SCAN").sections[1], scanOf("SCAN").sections[2]] },
      },
      "disk.optimize.scan": { data: { sessionID: "COPIES", includesCompressions: true, items: [] } },
      "disk.optimize.present": { data: { offeredItemIDs: [], supersededDiskItemIDs: [] } },
    }),
    title: "Nothing to free at this Scan",
    style: "SUCCESS",
  },
  {
    name: "week used (1.2.7 and 1.2.8: refused, exit 3)",
    setup: () => (keepFreeDiskAnswer(5, true), WEEK_USED),
    title: WORDS.reason,
    message: WORDS.reset,
    style: "FAILURE",
    action: "Open Mint",
    sent: ["disk.clean", "access.check"],
  },
  {
    name: "week runs out before the rows (1.2.7 and 1.2.8: every row blocked)",
    setup: () => (keepFreeDiskAnswer(5, true), WEEK_SHORT),
    title: WORDS.reason,
    message: WORDS.reset,
    style: "FAILURE",
    action: "Open Mint",
    sent: ["disk.clean"],
  },
  {
    name: "busy (mint-cli could not finish checking Mint)",
    setup: () => (keepFreeDiskAnswer(5, true), { ...ALL_GOOD, "disk.clean": { stderr: STATUS_WORDS.busy, exit: 5 } }),
    title: "Mint didn't answer in time",
    message: STATUS_WORDS.busy,
    style: "FAILURE",
  },
  {
    name: "failed (Mint's own words)",
    setup: () => (
      keepFreeDiskAnswer(5, true),
      { ...ALL_GOOD, "disk.clean": { refuse: "Mint could not read this folder." }, "access.check": ALL_GOOD["access.check"] }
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
        onlyTheTwoGroups(sent);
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
  const cli = standIn({ ...ALL_GOOD, "disk.clean": { data: CLEANED, sleepMs: 400 } });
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
    assert.deepEqual(api.host.screen.at(-1), { kind: "hud", title: "9.0 GB freed · 1.5 GB back · nothing deleted" });
  } finally {
    cli.done();
  }
});

test("F2: while it runs, the toast says how far, never a size the free week may not cover", async () => {
  freshRaycast();
  keepFreeDiskAnswer(5, true);
  const cli = standIn({ ...WEEK_SHORT, "disk.clean": { ...WEEK_SHORT["disk.clean"], sleepMs: 300 } });
  try {
    const { screen } = await pressToEnd(cli, "open");
    const running = screen.filter((one) => one.kind === "toast" && one.title?.startsWith("Deleting · "));
    assert.ok(running.length > 0, JSON.stringify(screen));
    for (const one of running) {
      assert.match(one.title!, /^Deleting · 0 of 2$/);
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
