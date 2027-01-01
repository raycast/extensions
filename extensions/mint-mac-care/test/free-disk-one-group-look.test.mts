// Round 9, VM walk 4 (12-03, /Volumes/MintVMs/runs/raycast-store-1203d/REPORT.md, F1): Mint's own Scan had run; Free
// Disk and Mac Status read "19.0 GB can come back", Optimizable "—". In Free Disk, ↵ "Scan Optimizable" landed "23.4 GB
// can come back", Optimizable 4.4 GB. Esc, Mac Status: "19.0 GB", Optimizable "—". Free Disk reopened: "19.0 GB".
//
// What must hold (fix7-totals.md, "Next VM walk" step 5; Yukun 2026-12-03, V-T1 "Yes, use those"): once Optimizable's
// look lands, the Disk total is Optimizable's listed rows + Safe to clean, and Mac Status and Free Disk reopened within
// the hour show the same figure. Both views' own expressions run here (`free-disk-view.mts`), Free Disk's effect that
// keeps what an opening found included, and `recent-store.ts` runs for real over an in-memory Raycast Cache
// (`raycast-api-stub.mjs`).
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import * as panes from "../src/free-disk-panes.ts";
import * as recent from "../src/recent-answer.ts";
import * as mintSaved from "../src/mint-saved.ts";
import {
  baseName,
  bucketsOf,
  chipsOf,
  type DiskScan,
  type OptimizePresent,
  type OptimizeScan,
} from "../src/mint-panes.ts";
import { balanced, evaluate } from "./source-expression.mts";
import {
  FREE_DISK_BODY,
  FREE_DISK_RENDER,
  GB,
  MAC_STATUS_BODY,
  bytesOf,
  copies as earlierCopies,
  item,
  js,
  moveRun,
  moved,
  present as earlierPresent,
  raycastScan,
  render,
  scanView,
  stateInitial,
  statusView,
  useMemo,
  viewFunction,
} from "./free-disk-view.mts";

register("./raycast-api-hook.mjs", import.meta.url);
const store = await import("../src/recent-store.ts");
const steps = await import("../src/free-disk-steps.ts");
const { Cache } = await import("./raycast-api-stub.mjs");
const cacheMap = () => (new Cache({ namespace: "mint-recent" }) as unknown as { values: Map<string, string> }).values;

const MINUTE = 60_000;
const VERSION = { capabilities: ["surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"] };
/** Free Disk's key on a Mint with both halves of Optimizable (1.1.3 and later). */
const KEY = "free-disk:2";

/** Mint's own last Scan (`disk.saved`): Safe to clean 19.0 GB, Yours 6.0 GB, Keep 2.4 GB. */
const mintScan: DiskScan = {
  sessionID: "SAVED",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        item("S1", "Xcode DerivedData", "/Users/y/Library/Developer/Xcode/DerivedData", 12.5 * GB, "rebuildable"),
        item("S2", "npm cache", "/Users/y/.npm/_cacache", 6.5 * GB, "rebuildable"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [item("Y1", "Windows11.iso", "/Users/y/Downloads/Windows11.iso", 6 * GB, "clutter")],
    },
    {
      id: "photos",
      title: "Photos",
      items: [item("K1", "Photos Library", "/Users/y/Pictures/Photos Library.photoslibrary", 2.4 * GB, "personal")],
    },
  ],
};
/** ↵ "Scan Optimizable": 4.4 GB of idle files. */
const X = 4.4 * GB;
const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    { id: "P1", path: "/Users/y/Movies/clip.mov", estimatedSavingBytes: 3 * GB, kind: "compression", reason: "Idle" },
    {
      id: "P2",
      path: "/Users/y/Movies/take2.mov",
      estimatedSavingBytes: 1.4 * GB,
      kind: "compression",
      reason: "Idle",
    },
  ],
};
const present: OptimizePresent = { offeredItemIDs: ["P1", "P2"], supersededDiskItemIDs: [] };
/** The Disk page's groups from Mint's Scan, Optimizable 3.8 GB from before Mint's own look at copies. */
const pageGroups = { optimizableBytes: 3.8 * GB, safeToCleanBytes: 19 * GB, yoursBytes: 6 * GB, keepBytes: 2.4 * GB };

/** The walk's Mac at `now`: Mint scanned 30 min before and looked at copies in its own window 25 min before. */
function mac(now = Date.now()) {
  const mintScanAt = now - 30 * MINUTE;
  return {
    now,
    mintScanAt,
    mintCopiesAt: now - 25 * MINUTE,
    savedAnswer: {
      available: true,
      sessionID: mintScan.sessionID,
      sections: mintScan.sections,
      savedAt: new Date(mintScanAt).toISOString(),
      askedAt: now - 2 * MINUTE,
    },
    page: { groups: pageGroups, at: mintScanAt },
    menuBar: { at: mintScanAt, reclaimableBytes: 19 * GB },
  };
}
type Mac = ReturnType<typeof mac>;

/** A Mac whose Raycast has kept nothing yet; Free Disk listed Mint's last Scan once (`keepSaved`). */
function freshMac(now?: number) {
  cacheMap().clear();
  const m = mac(now);
  store.keepSaved("S", m.savedAnswer);
  return m;
}

/** Every pure function the views call, by its own name, and the store as it runs. */
const pure = {
  ...recent,
  ...list,
  ...panes,
  ...store,
  bucketsOf,
  chipsOf,
  diskTotal: mintSaved.diskTotal,
  // A view's `ray develop` log line (round 11), when the view has one: nothing in a test.
  devHeap: () => undefined,
  lastScanStamp: () => "S",
};

/** A view's `useState` first value, or nothing when the view does not declare it (before round 9). */
function maybeState<T>(name: string, scope: Record<string, unknown>): T | undefined {
  try {
    return stateInitial<T>(scanView, name, scope, FREE_DISK_BODY);
  } catch (error) {
    if (String(error).includes("no useState")) return undefined;
    throw error;
  }
}

type Opening = {
  /** This opening's own looks that answered. */
  scanData?: DiskScan;
  copiesData?: OptimizeScan;
  presentData?: OptimizePresent;
  copiesDoneAt?: number;
  scanDoneAt?: number;
  copiesSpent?: string;
};

/**
 * Free Disk opened at `m.now`, `copiesAt` being when `clone-dedupe-scan.json` was last written as the opening reads it:
 * its first values from the cache, then one render of its own expressions.
 */
function freeDisk(m: Mac, copiesAt: number | undefined, o: Opening = {}) {
  const head = render(scanView, FREE_DISK_BODY, ["copiesKey"], {
    ...pure,
    keptKey: KEY,
    restoredPhase: undefined,
    savedRows: true,
  });
  const opened = stateInitial<list.KeptAnswer | undefined>(scanView, "opened", head, FREE_DISK_BODY);
  const openedActs = stateInitial<boolean>(scanView, "openedActs", { ...head, opened }, FREE_DISK_BODY);
  const askSaved = stateInitial<boolean>(scanView, "askSaved", { ...head, opened, openedActs }, FREE_DISK_BODY);
  // The look kept alone: a box read once (round 11), a state before.
  const keptAlone = maybeState<{ current: unknown }>("keptAlone", head) ?? {
    current: maybeState<unknown>("lookAlone", head),
  };
  let sessions = list.NO_SESSIONS;
  if (opened && openedActs)
    sessions = list.nextSessions(sessions, { kind: "kept", sessionID: opened.data.disk.sessionID });
  if (askSaved)
    sessions = list.nextSessions(sessions, { kind: "saved", sessionID: "SAVED", askedAt: m.now - 2 * MINUTE });
  if (o.scanData)
    sessions = list.nextSessions(sessions, { kind: "scanAnswered", sessionID: o.scanData.sessionID, seenAt: m.now });
  const scope = {
    ...head,
    useMemo,
    saved: askSaved
      ? { data: m.savedAnswer, isLoading: false, error: undefined }
      : { data: undefined, isLoading: false, error: undefined },
    keptSaved: undefined,
    askSaved,
    scan: { data: o.scanData, isLoading: false },
    copies: { data: o.copiesData, isLoading: false },
    present: { data: o.presentData },
    lastScan: { current: o.scanData },
    opened,
    openedActs,
    sessions,
    sessionsRef: { current: sessions },
    kept: { current: opened },
    keptAlone,
    menuBar: m.menuBar,
    look: { disk: Boolean(o.scanData), copies: Boolean(o.copiesData) },
    grouped: true,
    bothHalves: true,
    strike: { gone: new Set(), struck: new Set() },
    receipts: {},
    ticks: new Map(),
    page: m.page,
    copiesAt,
    leftThere: store.optimizableLeft(),
    copiesDoneAt: { current: o.copiesDoneAt ?? 0 },
    scanDoneAt: { current: o.scanDoneAt ?? 0 },
    copiesSpent: o.copiesSpent,
  };
  const values = render(
    scanView,
    FREE_DISK_BODY,
    [...FREE_DISK_RENDER, "partitioned", "copiesLive", "pageFigure", "total"],
    scope,
  );
  return values as Record<string, unknown> & {
    source: string;
    sections: list.Section[];
    pageFigure: panes.PageFigure;
    total: ReturnType<typeof mintSaved.diskTotal>;
    copiesLive: boolean;
    copiesAnswer?: OptimizeScan;
  };
}

/** Free Disk's effect that keeps what this opening found for the next one (the one that calls `answerToKeep`), once. */
function keepEffect(values: Record<string, unknown>) {
  const call = scanView.indexOf("answerToKeep({", FREE_DISK_BODY);
  const start = scanView.lastIndexOf("useEffect(", call);
  const effect = evaluate<() => void>(js(`((effect) => effect)(${balanced(scanView, start, "(")})`), {
    ...pure,
    ...values,
  });
  effect();
}

/** A function a view declares at its top level (`function name(…) { … }`), as a function of `scope`'s names. */
function viewDeclared<F>(src: string, name: string, scope: Record<string, unknown>): F {
  const start = src.indexOf(`\nfunction ${name}(`);
  if (start < 0) throw new Error(`no function ${name} in the view`);
  const params = balanced(src, start, "(");
  const open = src.indexOf("{\n", src.indexOf(params, start) + params.length);
  const text = `${src.slice(start, open)}{${balanced(src, open, "{")}}`;
  return evaluate<F>(js(`(${text.trim()})`), scope);
}

/** Mac Status opened at `m.now`: its Disk figures from its own expressions, the total from its own `diskTotal` call. */
function macStatus(m: Mac, copiesAt: number | undefined) {
  const scope: Record<string, unknown> = {
    ...pure,
    useRef: <T,>(value: T) => ({ current: value }),
    version: VERSION,
    status: { data: { groups: { ...pageGroups, scannedAt: new Date(m.mintScanAt).toISOString() } } },
    saved: m.page,
    savedWhere: { scannedAt: new Date(m.mintScanAt).toISOString(), places: [] },
    menuBar: m.menuBar,
    diskRun: undefined,
    runEnded: store.lastRunEnded(),
    fresh: { data: undefined, isLoading: false },
    copiesAt,
    leftThere: store.optimizableLeft(),
  };
  scope.parsedTime = viewDeclared(statusView, "parsedTime", scope);
  scope.freeDiskKey = viewDeclared(statusView, "freeDiskKey", scope);
  scope.lastMintScan = () => m.menuBar;
  scope.newerFreeDiskLook = viewDeclared(statusView, "newerFreeDiskLook", scope);
  // Round 11: Free Disk's kept answers are read once per opening (`useState`), Safe to clean by `statusSafeToClean`.
  const head = render(statusView, MAC_STATUS_BODY, ["groups", "pageAt", "counted"], scope);
  const freeDiskLook = stateInitial<unknown>(statusView, "freeDiskLook", head, MAC_STATUS_BODY);
  const first = render(
    statusView,
    MAC_STATUS_BODY,
    ["freeDisk", "running", "figuresFrom", "savedRows", "afterRun", "lookOf"],
    { ...head, freeDiskLook },
  );
  const keptLook = stateInitial<unknown>(statusView, "keptLook", first, MAC_STATUS_BODY);
  // Round 15 (F4): Safe to clean's last answer stands in when its read failed (`freshFailed`, `lastLook`, `lastStands`).
  const asked = render(statusView, MAC_STATUS_BODY, ["freeDiskActs", "askSaved", "freshFailed"], {
    ...first,
    keptLook,
  });
  const lastLook = stateInitial<unknown>(
    statusView,
    "lastLook",
    { ...asked, readLastSaved: store.readLastSaved },
    MAC_STATUS_BODY,
  );
  const values = render(
    statusView,
    MAC_STATUS_BODY,
    [
      ...[
        "lastStands",
        "freshLook",
        "asking",
        "showOlder",
        "older",
        "lookOfOlder",
        "olderLook",
        "cleaned",
        "holds",
        "heldLook",
      ],
      ...["shownLook", "safe", "safeToClean"],
    ],
    {
      ...asked,
      lastLook,
      before: undefined,
    },
  );
  const call = statusView.indexOf("= diskTotal(", MAC_STATUS_BODY);
  const total = evaluate<ReturnType<typeof mintSaved.diskTotal>>(
    js(`diskTotal(${balanced(statusView, call, "(")})`),
    values,
  );
  const search = mintSaved.statusSearchLine({ getBack: total.getBack, known: total.known, answered: true, onFor: [] });
  return { ...values, total, search };
}

/** The views read the clock themselves (`Date.now()`): `make` runs as if it were `time`. */
function atTime<T>(time: number, make: () => T): T {
  const realNow = Date.now;
  Date.now = () => time;
  try {
    return make();
  } finally {
    Date.now = realNow;
  }
}

const optimizableOf = (sections: list.Section[]) => sections.find((section) => section.key === "optimizable");
const line = (view: ReturnType<typeof freeDisk>) => panes.diskLine(view.sections, view.pageFigure);

test("F1: Mint's last Scan listed, ↵ looks only at Optimizable: Mac Status and Free Disk reopened show X and X + Safe to clean", () => {
  const m = freshMac();
  // 1. Mint's own Scan ran and Mint looked at copies after its Disk page drew: Optimizable "—" on both, 19.0 GB.
  const before = freeDisk(m, m.mintCopiesAt);
  assert.equal(before.source, "saved");
  assert.equal(before.total.getBack, 19 * GB);
  assert.equal(before.total.optimizable, undefined);
  assert.equal(macStatus(m, m.mintCopiesAt).total.getBack, 19 * GB);
  // 2. ↵ "Scan Optimizable" lands in this opening: X bytes, and the Disk line counts them.
  const landed = m.now - MINUTE;
  const looked = freeDisk(m, m.mintCopiesAt, { copiesData: copies, presentData: present, copiesDoneAt: landed });
  assert.equal(looked.total.getBack, 19 * GB + X);
  assert.equal(line(looked), "23.4 GB can come back");
  keepEffect(looked);
  // 3. Esc, Mac Status within the hour (the look wrote `clone-dedupe-scan.json` as it landed): the same total.
  const status = macStatus(m, landed);
  assert.equal(status.total.optimizable, X, `Mac Status Optimizable ${String(status.total.optimizable)}`);
  assert.equal(status.total.getBack, 19 * GB + X, `Mac Status total ${Number(status.total.getBack) / GB} GB`);
  assert.equal(status.search, "23.4 GB can come back · Auto Care off");
  // 4. Free Disk reopened: Optimizable X listed beside Mint's last Scan, the Disk total X + Safe to clean.
  const reopened = freeDisk(m, landed);
  assert.equal(reopened.source, "saved");
  assert.equal(optimizableOf(reopened.sections)?.state, "rows", "Free Disk lists the copies it looked at");
  assert.equal(bytesOf(reopened.sections, "optimizable"), X);
  assert.equal(bytesOf(reopened.sections, "safeToClean"), 19 * GB);
  assert.equal(bytesOf(reopened.sections, "yours"), 6 * GB, "Yours keeps its own figure");
  assert.equal(reopened.total.getBack, 19 * GB + X, "Yours is never in the total");
  assert.equal(reopened.total.getBack, status.total.getBack);
  assert.equal(line(reopened), "23.4 GB can come back");
  // Within Mint's 14 minutes of the look, ↵ optimizes them without looking again.
  assert.equal(reopened.copiesLive, true);
});

test("F1 with a kept Raycast Scan: ↵ on Optimizable alone keeps both; the newer look replaces the kept copies, held once", () => {
  const m = freshMac();
  const scanned = m.now - 3 * MINUTE;
  // A Raycast Scan with an earlier copies look (4.5 GB), kept by its opening.
  store.keepRecent(
    KEY,
    recent.answerToKeep({
      at: scanned,
      disk: raycastScan,
      copies: earlierCopies,
      present: earlierPresent,
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
    })!,
  );
  const before = freeDisk(m, scanned);
  assert.equal(before.source, "kept");
  assert.equal(bytesOf(before.sections, "optimizable"), 4.5 * GB);
  // ↵ "Scan Optimizable": X lands, and the opening keeps it.
  const landed = m.now - MINUTE;
  const looked = freeDisk(m, scanned, { copiesData: copies, presentData: present, copiesDoneAt: landed });
  assert.equal(looked.total.getBack, 18.5 * GB + X);
  keepEffect(looked);
  const status = macStatus(m, landed);
  assert.equal(status.total.optimizable, X, `Mac Status Optimizable ${String(status.total.optimizable)}`);
  assert.equal(status.total.getBack, 18.5 * GB + X);
  const reopened = freeDisk(m, landed);
  assert.equal(reopened.source, "kept");
  assert.equal(bytesOf(reopened.sections, "optimizable"), X, "Free Disk lists the newer look, not the kept 4.5 GB");
  assert.equal(bytesOf(reopened.sections, "safeToClean"), 18.5 * GB);
  assert.equal(reopened.total.getBack, status.total.getBack);
  assert.equal(reopened.copiesLive, true);
  // Bounds: the copies are held once, and each key holds one record however many looks land.
  assert.equal(store.readRecent<list.FreeDiskAnswer>(KEY)?.data.copies, undefined, "the kept answer's copies went");
  for (let index = 0; index < 3; index++)
    keepEffect(freeDisk(m, landed, { copiesData: copies, presentData: present, copiesDoneAt: landed }));
  assert.deepEqual([...cacheMap().keys()].filter((key) => key.startsWith("free-disk:")).sort(), [KEY, `${KEY}:copies`]);
});

test('Mint\'s own look at copies, none in Raycast: both screens read Optimizable the same way, "—" while the look is newer than the page', () => {
  const m = freshMac();
  // Mint looked at copies after its Disk page drew: the page's 3.8 GB is not counted, by either, and both read "—".
  const fd = freeDisk(m, m.mintCopiesAt);
  const ms = macStatus(m, m.mintCopiesAt);
  assert.equal(fd.total.optimizable, undefined);
  assert.equal(ms.total.optimizable, undefined);
  assert.equal(fd.total.optimizableUnknown, true);
  assert.equal(ms.total.optimizableUnknown, true);
  assert.equal(fd.total.getBack, 19 * GB);
  assert.equal(ms.total.getBack, fd.total.getBack);
  assert.equal(line(fd), "19.0 GB can come back");
  assert.equal(ms.search, "19.0 GB can come back · Auto Care off");
  // Mint's look before its page drew: both count the page's figure.
  const earlier = m.mintScanAt - 10 * MINUTE;
  assert.equal(freeDisk(m, earlier).total.getBack, 19 * GB + 3.8 * GB);
  assert.equal(macStatus(m, earlier).total.getBack, 19 * GB + 3.8 * GB);
});

test("copiesSpent: an Optimize spends the look kept alone; neither screen offers or counts it again", async () => {
  const m = freshMac();
  const landed = m.now - MINUTE;
  keepEffect(freeDisk(m, m.mintCopiesAt, { copiesData: copies, presentData: present, copiesDoneAt: landed }));
  const reopened = freeDisk(m, landed);
  assert.equal(bytesOf(reopened.sections, "optimizable"), X);
  // ↵ optimizes the listed copies: the view's own Optimize, Mint answering at once.
  let spent: string | undefined;
  // What AI Agents and Mint Insights count from here on (the walk of 12-31): the look, less what went.
  const told: Array<{ at: number; done: string[] }> = [];
  const optimize = viewFunction<(bucket: unknown, entries: unknown[]) => Promise<unknown>>(
    scanView,
    "optimizeEntries",
    {
      ...pure,
      ...reopened,
      act: async (_bucket: unknown, _entries: unknown, _verb: string, request: (token: string) => Promise<unknown>) =>
        request("TOKEN"),
      // Free Disk's own Optimize step (round 13: Get Back Space calls it too), Mint answering at once.
      optimizeCopies: (input: Parameters<typeof steps.optimizeCopies>[0]) =>
        steps.optimizeCopies(input, {
          run: async () => ({ reclaimedBytes: X, cancelled: false, failures: [] }),
          held: async () => false,
        }),
      partition: present,
      copiesDoneAt: { current: 0 },
      copiesKept: { at: landed },
      keepLookAfter: (look: { at: number }, done: string[]) => told.push({ at: look.at, done }),
      OPTIMIZE_RUN_KEY: "disk.optimize",
      expectedDuration: () => 30,
      setCopiesSpent: (value: string | undefined) => {
        spent = value;
      },
      optimizableLeft: () => undefined,
      setLeftThere: () => undefined,
      cli: "/usr/local/bin/mint-cli",
    },
    FREE_DISK_BODY,
  );
  const optimizable = optimizableOf(reopened.sections)!;
  await optimize(
    optimizable,
    optimizable.rows.map((row) => row.entry),
  );
  assert.equal(spent, "COPIES");
  assert.deepEqual(told, [{ at: landed, done: copies.items.map((copy) => copy.id) }]);
  // The opening renders with its copies spent; its effect runs again and writes nothing back.
  keepEffect(
    freeDisk(m, landed, { copiesData: copies, presentData: present, copiesDoneAt: landed, copiesSpent: spent }),
  );
  const after = freeDisk(m, landed);
  assert.notEqual(optimizableOf(after.sections)?.state, "rows");
  assert.equal(after.total.optimizable, undefined);
  assert.equal(macStatus(m, landed).total.optimizable, undefined);
  assert.equal(macStatus(m, landed).total.getBack, after.total.getBack);
  // A run that left some: both say what is left, one total, until Mint looks at copies again (2027-01-01).
  store.noteOptimizableLeft(X / 2, m.now);
  const [list2, status2] = [freeDisk(m, landed), macStatus(m, landed)];
  assert.equal(list2.total.optimizable, X / 2);
  assert.equal(status2.total.optimizable, X / 2);
  assert.equal(status2.total.getBack, list2.total.getBack);
  assert.notEqual(optimizableOf(list2.sections)?.state, "rows", "a figure, never rows ↵ could act on");
  assert.equal(list2.pageFigure.left, true, "said to be what the last run left, not Mint's Disk page");
  const looked = m.now + 10 * MINUTE;
  assert.equal(freeDisk(m, looked).total.optimizable, undefined);
  assert.equal(macStatus(m, looked).total.optimizable, undefined);
});

test("C-F19 and the hour: past Mint's 14 minutes the kept look is listed and ↵ looks again; past the hour neither screen has it", () => {
  const m = freshMac();
  const landed = m.now - MINUTE;
  keepEffect(freeDisk(m, m.mintCopiesAt, { copiesData: copies, presentData: present, copiesDoneAt: landed }));
  // 20 minutes on: listed for its hour, but Mint no longer holds its session.
  const shown = atTime(m.now + 20 * MINUTE, () => freeDisk(m, landed));
  assert.equal(bytesOf(shown.sections, "optimizable"), X);
  assert.equal(shown.copiesLive, false, "↵ looks at copies again before anything is optimized");
  assert.equal(atTime(m.now + 20 * MINUTE, () => macStatus(m, landed)).total.optimizable, X);
  // An hour on, by the look's own time: neither screen has it.
  const gone = atTime(m.now + 61 * MINUTE, () => freeDisk(m, landed));
  assert.notEqual(optimizableOf(gone.sections)?.state, "rows");
  assert.equal(gone.total.optimizable, undefined);
  assert.equal(atTime(m.now + 61 * MINUTE, () => macStatus(m, landed)).total.optimizable, undefined);
});

test("C-F2: a look kept alone after a clean never writes the pre-clean Scan back; the next opening lists what the clean left", () => {
  const m = freshMac();
  const scanned = m.now - 3 * MINUTE;
  store.keepRecent(
    KEY,
    recent.answerToKeep({
      at: scanned,
      disk: raycastScan,
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
    })!,
  );
  const landed = m.now - 2 * MINUTE;
  const looked = { copiesData: copies, presentData: present, copiesDoneAt: landed };
  keepEffect(freeDisk(m, scanned, looked));
  // "Concert tickets.pdf" goes to the Trash with the kept answer's session; the clean ends (`settleDiskRun`).
  store.settleDiskRun(moveRun(m.now - 90_000, store.runAnswerFile("MOVE")), { phase: "ended", answer: moved });
  // The same opening's effect runs again (its copies partitioned again): nothing from before the clean comes back.
  keepEffect(freeDisk(m, landed, looked));
  const reopened = freeDisk(m, landed);
  const kept = store.readRecent<list.FreeDiskAnswer>(KEY)!;
  const paths = kept.data.disk.sections.flatMap((section) => section.items.map((one) => one.path));
  assert.equal(paths.includes("/Users/y/Downloads/Concert tickets.pdf"), false);
  assert.equal(bytesOf(reopened.sections, "optimizable"), X);
  assert.equal(reopened.total.getBack, 18.5 * GB + X);
  assert.equal(macStatus(m, landed).total.getBack, reopened.total.getBack);
});

test("a missing, broken or half-written kept look is let go: Optimizable reads as if none was kept, on both screens", () => {
  for (const raw of [undefined, "{", JSON.stringify({ at: Date.now(), data: { copies: { sessionID: "C" } } })]) {
    const m = freshMac();
    if (raw !== undefined) cacheMap().set(`${KEY}:copies`, raw);
    assert.equal(freeDisk(m, m.mintCopiesAt).total.getBack, 19 * GB, String(raw));
    assert.equal(macStatus(m, m.mintCopiesAt).total.getBack, 19 * GB, String(raw));
  }
  const halfWritten = { alone: { at: Date.now(), data: { copies: { sessionID: "C" } } }, now: Date.now() };
  assert.equal(list.keptCopies?.(halfWritten as never), undefined);
});
