// Free Disk and Mac Status opened on one Mac, through each view's own expressions (`free-disk-view.mts`), with
// `recent-store.ts` running for real over an in-memory Raycast Cache (`raycast-api-stub.mjs`). Round 11 (VM walk 5,
// 12-03, `/Volumes/MintVMs/runs/raycast-store-1203e/REPORT.md`): the two screens are compared at one moment, so
// what each shows is what its view's code computes, never a copy of it.
import { register } from "node:module";
import * as list from "../src/free-disk-list.ts";
import * as panes from "../src/free-disk-panes.ts";
import * as recent from "../src/recent-answer.ts";
import * as mintSaved from "../src/mint-saved.ts";
import type { OlderScan } from "../src/older-scan.ts";
import { bucketsOf, chipsOf, type DiskScan, type OptimizePresent, type OptimizeScan } from "../src/mint-panes.ts";
import { balanced, evaluate, valueAfter } from "./source-expression.mts";
import {
  FREE_DISK_BODY,
  FREE_DISK_RENDER,
  MAC_STATUS_BODY,
  js,
  render,
  scanView,
  stateInitial,
  statusView,
  useMemo,
} from "./free-disk-view.mts";

register("./raycast-api-hook.mjs", import.meta.url);
export const store = await import("../src/recent-store.ts");
const { devHeap } = await import("../src/dev-heap.ts");
const { Cache } = await import("./raycast-api-stub.mjs");
export const cacheMap = () =>
  (new Cache({ namespace: "mint-recent" }) as unknown as { values: Map<string, string> }).values;

export const MINUTE = 60_000;
export const VERSION = { capabilities: ["surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"] };
/** Free Disk's key on a Mint with both halves of Optimizable (1.1.3 and later). */
export const KEY = "free-disk:2";
/** The `last-scan.json` both views read, as `lastScanStamp` says it. */
export const STAMP = "S";

/** One Mac at one moment: Mint's last Scan (`disk.saved`), its Disk page's groups and places, and its menu bar. */
export type Mac = {
  now: number;
  savedAnswer: {
    available: boolean;
    sessionID: string;
    sections: DiskScan["sections"];
    keep?: DiskScan["keep"];
    savedAt: string;
    askedAt: number;
  };
  page: {
    groups: { optimizableBytes: number; safeToCleanBytes: number; yoursBytes: number; keepBytes: number };
    at: number;
  };
  places: mintSaved.SavedPlace[];
  menuBar: { at: number; reclaimableBytes: number };
  /** Mint's last Scan is past its day (`savedPastItsDay`), and the Scan there is to show then (`readOlderScan`). */
  older?: OlderScan;
  /** What was listed before Mint's newer Scan (`readListedBefore`). */
  listedBefore?: OlderScan;
};

/** Every pure function the views call, by its own name, and the store as it runs. */
export const pure = {
  ...recent,
  ...list,
  ...panes,
  ...store,
  ...mintSaved,
  bucketsOf,
  chipsOf,
  devHeap,
  lastScanStamp: () => STAMP,
};

/** A view's `useState` first value, or nothing when the view does not declare it. */
function maybeState<T>(src: string, name: string, scope: Record<string, unknown>, from: number): T | undefined {
  try {
    return stateInitial<T>(src, name, scope, from);
  } catch (error) {
    if (String(error).includes("no useState")) return undefined;
    throw error;
  }
}

/** A function a view declares at its top level (`function name(…) { … }`), as a function of `scope`'s names. */
export function viewDeclared<F>(src: string, name: string, scope: Record<string, unknown>): F {
  const start = src.indexOf(`\nfunction ${name}(`);
  if (start < 0) throw new Error(`no function ${name} in the view`);
  const params = balanced(src, start, "(");
  const open = src.indexOf("{\n", src.indexOf(params, start) + params.length);
  const text = `${src.slice(start, open)}{${balanced(src, open, "{")}}`;
  return evaluate<F>(js(`(${text.trim()})`), scope);
}

/** The views read the clock themselves (`Date.now()`): `make` runs as if it were `time`. */
export function atTime<T>(time: number, make: () => T): T {
  const realNow = Date.now;
  Date.now = () => time;
  try {
    return make();
  } finally {
    Date.now = realNow;
  }
}

/** What an opening of Free Disk has from its own looks, and how Mint's last Scan answered it. */
export type FreeDiskOpening = {
  copiesData?: OptimizeScan;
  presentData?: OptimizePresent;
  copiesDoneAt?: number;
  copiesSpent?: string;
  /** `disk.saved` is still on its way. */
  savedAsking?: boolean;
  /** What happened to the sessions in this opening after it opened (a clean sent, answered…), in order. */
  events?: list.DiskSessionEvent[];
  /** The kept answer as the view holds it after `setOpened` (round 14: set aside once Mint's last Scan took its place). */
  openedNow?: list.KeptAnswer | null;
  /** When the last clean ended, as this render reads it (a clean of this opening ended after it opened). */
  runEndedNow?: number;
};

/**
 * Free Disk opened at `m.now`, `copiesAt` being when `clone-dedupe-scan.json` was last written: its first values from
 * the cache, then one render of its own expressions, its Disk line and its search bar.
 */
export function freeDisk(m: Mac, copiesAt: number | undefined, o: FreeDiskOpening = {}) {
  const head = render(scanView, FREE_DISK_BODY, ["keptKey", "copiesKey"], {
    ...pure,
    bothHalves: true,
    FREE_DISK_ANSWER: store.FREE_DISK_ANSWER,
    restoredPhase: undefined,
    savedRows: true,
  });
  const openedFirst = stateInitial<list.KeptAnswer | undefined>(scanView, "opened", head, FREE_DISK_BODY);
  const openedActs = stateInitial<boolean>(scanView, "openedActs", { ...head, opened: openedFirst }, FREE_DISK_BODY);
  const askSaved = stateInitial<boolean>(
    scanView,
    "askSaved",
    { ...head, opened: openedFirst, openedActs },
    FREE_DISK_BODY,
  );
  const opened = o.openedNow === undefined ? openedFirst : (o.openedNow ?? undefined);
  const keptSaved = stateInitial<unknown>(scanView, "keptSaved", { ...head, askSaved }, FREE_DISK_BODY);
  // The look kept alone: a box read once (round 11), a state before.
  const keptAlone = maybeState<{ current: unknown }>(scanView, "keptAlone", head, FREE_DISK_BODY) ?? {
    current: maybeState<unknown>(scanView, "lookAlone", head, FREE_DISK_BODY),
  };
  let sessions = list.NO_SESSIONS;
  if (openedFirst && openedActs)
    sessions = list.nextSessions(sessions, { kind: "kept", sessionID: openedFirst.data.disk.sessionID });
  if (askSaved && !o.savedAsking)
    sessions = list.nextSessions(sessions, {
      kind: "saved",
      sessionID: m.savedAnswer.sessionID,
      askedAt: m.savedAnswer.askedAt,
    });
  for (const event of o.events ?? []) sessions = list.nextSessions(sessions, event);
  const scope = {
    ...head,
    useMemo,
    saved:
      askSaved && !o.savedAsking
        ? { data: m.savedAnswer, isLoading: false, error: undefined }
        : { data: undefined, isLoading: askSaved, error: undefined },
    keptSaved,
    askSaved,
    pastItsDay: Boolean(m.older),
    readOlderScan: () => m.older,
    readListedBefore: () => m.listedBefore,
    scan: { data: undefined, isLoading: false },
    copies: { data: o.copiesData, isLoading: false },
    present: { data: o.presentData },
    lastScan: { current: undefined },
    opened,
    openedActs,
    sessions,
    sessionsRef: { current: sessions },
    kept: { current: openedFirst },
    keptAlone,
    menuBar: m.menuBar,
    look: { disk: false, copies: Boolean(o.copiesData) },
    grouped: true,
    strike: { gone: new Set(), struck: new Set() },
    receipts: {},
    ticks: new Map(),
    page: m.page,
    copiesAt,
    leftThere: store.optimizableLeft(),
    copiesDoneAt: { current: o.copiesDoneAt ?? 0 },
    scanDoneAt: { current: 0 },
    copiesSpent: o.copiesSpent,
    ...(o.runEndedNow === undefined ? {} : { lastRunEnded: () => o.runEndedNow }),
    run: undefined,
    diskProgress: undefined,
    copiesProgress: undefined,
  };
  const values = render(
    scanView,
    FREE_DISK_BODY,
    [
      ...FREE_DISK_RENDER,
      "partitioned",
      "copiesLive",
      "listedAt",
      "listedTime",
      "pageFigure",
      "total",
      "listedBytes",
      "runDone",
      "runShare",
      "runBucket",
      "runLine",
      "lookLine",
      "scanning",
      "now",
      "status",
    ],
    scope,
  ) as Record<string, unknown> & {
    source?: string;
    sections: list.Section[];
    pageFigure: panes.PageFigure;
    total: ReturnType<typeof mintSaved.diskTotal>;
    status: list.Status;
  };
  // The Scan section's subtitle, as the view writes it: the total over both buckets listed by source (2026-12-30).
  const opening = '<List.Section title="Scan" subtitle=';
  const at = scanView.indexOf(opening, FREE_DISK_BODY);
  const diskLine = evaluate<string | undefined>(js(`(${balanced(scanView, at + opening.length, "{")})`), values);
  return { ...values, diskLine, search: values.status.placeholder };
}

/** Free Disk's effect that keeps what this opening found for the next one (the one that calls `answerToKeep`), once. */
export function keepEffect(values: Record<string, unknown>) {
  const call = scanView.indexOf("answerToKeep({", FREE_DISK_BODY);
  const start = scanView.lastIndexOf("useEffect(", call);
  const effect = evaluate<() => void>(js(`((effect) => effect)(${balanced(scanView, start, "(")})`), {
    ...pure,
    ...values,
  });
  effect();
}

/** How Mac Status's own read of Mint's last Scan answers when the view asks it: at once, or not yet. */
export type StatusOpening = {
  savedAsking?: boolean;
  /** Safe to clean as this command drew it before it read Mint again. */
  before?: { at: number; safeToCleanBytes: number; parts: list.FigurePart[] };
  /** The Mint it asks (`mint-cli version --json` capabilities); the 1.2.7 walk's by default. */
  version?: { capabilities: string[] };
};

/**
 * Mac Status opened at `m.now`: its first values, whether it asks `disk.saved` (its own `execute:` option), then its
 * Disk figures, its total from its own `diskTotal` call, its search bar from its own `placeholder`, and what each Disk
 * row's pane lists under its figure.
 */
export function macStatus(m: Mac, copiesAt: number | undefined, o: StatusOpening = {}) {
  const scannedAt = new Date(m.page.at).toISOString();
  const scope: Record<string, unknown> = {
    ...pure,
    useRef: <T,>(value: T) => ({ current: value }),
    version: o.version ?? VERSION,
    status: { data: { groups: { ...m.page.groups, scannedAt } } },
    menuBar: m.menuBar,
    pastItsDay: Boolean(m.older),
    readOlderScan: () => m.older,
    readListedBefore: () => m.listedBefore,
    diskRun: undefined,
    runEnded: store.lastRunEnded(),
    copiesAt,
    leftThere: store.optimizableLeft(),
    onFor: [],
    drawn: { current: o.before },
    FREE_DISK_ANSWER: store.FREE_DISK_ANSWER,
    readDiskRun: () => undefined,
  };
  scope.parsedTime = viewDeclared(statusView, "parsedTime", scope);
  scope.freeDiskKey = viewDeclared(statusView, "freeDiskKey", scope);
  scope.lastMintScan = () => m.menuBar;
  scope.newerFreeDiskLook = viewDeclared(statusView, "newerFreeDiskLook", scope);
  // Read once per opening from Mint's files: the Disk page's groups and places, the menu bar's figure.
  let values: Record<string, unknown> = {
    ...scope,
    saved: m.page,
    savedWhere: { scannedAt, places: m.places },
  };
  values = { ...values, ...render(statusView, MAC_STATUS_BODY, ["groups", "pageAt", "counted"], values) };
  const lookState = maybeState<unknown>(statusView, "freeDiskLook", values, MAC_STATUS_BODY);
  if (lookState) values.freeDiskLook = lookState;
  values = {
    ...values,
    ...render(
      statusView,
      MAC_STATUS_BODY,
      [...(lookState ? [] : ["freeDiskLook"]), "freeDisk", "running", "figuresFrom", "savedRows", "afterRun", "lookOf"],
      values,
    ),
  };
  if (lookState) values.freeDiskLook = lookState;
  values.keptLook = stateInitial<unknown>(statusView, "keptLook", values, MAC_STATUS_BODY);
  values = { ...values, ...render(statusView, MAC_STATUS_BODY, ["freeDiskActs", "askSaved"], values) };
  // Whether the view asks Mint's last Scan now: its own `execute:` option of `fresh`.
  const freshAt = statusView.indexOf("const fresh = usePromise(", MAC_STATUS_BODY);
  const asks = evaluate<boolean>(js(valueAfter(statusView.slice(freshAt), "const fresh", "execute:")), values);
  values.fresh = asks
    ? o.savedAsking
      ? { data: undefined, isLoading: true }
      : { data: { ...m.savedAnswer, stamp: STAMP }, isLoading: false }
    : { data: undefined, isLoading: false };
  // Round 15 (F4): Safe to clean's last answer stands in when its read failed (`freshFailed`, `lastLook`, `lastStands`).
  values = { ...values, ...render(statusView, MAC_STATUS_BODY, ["freshFailed"], values) };
  values.lastLook = stateInitial<unknown>(statusView, "lastLook", values, MAC_STATUS_BODY);
  values = {
    ...values,
    ...render(
      statusView,
      MAC_STATUS_BODY,
      ["lastStands", "freshLook", "asking", "showOlder", "older", "lookOfOlder", "olderLook"],
      values,
    ),
  };
  // Safe to clean as it was before Mint is read: drawn by this command, else listed by either before (walk 9).
  values.before = stateInitial<unknown>(statusView, "before", values, MAC_STATUS_BODY);
  values = {
    ...values,
    ...render(
      statusView,
      MAC_STATUS_BODY,
      ["cleaned", "holds", "heldLook", "shownLook", "safe", "safeToClean"],
      values,
    ),
  };
  const call = statusView.indexOf("= diskTotal(", MAC_STATUS_BODY);
  const total = evaluate<ReturnType<typeof mintSaved.diskTotal>>(
    js(`diskTotal(${balanced(statusView, call, "(")})`),
    values,
  );
  values = { ...values, ...total, total };
  values = {
    ...values,
    ...render(
      statusView,
      MAC_STATUS_BODY,
      [
        "groupsAt",
        "newestScan",
        "figuresBehind",
        "places",
        "placeParts",
        "optimizableParts",
        "safeToCleanParts",
        "noGroups",
        "placeholder",
      ],
      values,
    ),
  };
  // Each Disk row's pane: the figure its accessory shows, and the labels it lists under it (`where`, then `parts` from
  // round 11), from the view's own `diskItem`.
  const itemAt = statusView.indexOf("const diskItem = ", MAC_STATUS_BODY);
  const pane = (bucket: "optimizable" | "rebuildable") => {
    const row = { bucket };
    const key = bucket === "optimizable" ? "optimizable" : "safeToClean";
    // `diskItem(row, bytes, other)`: the figure the view hands that row.
    const bytes = (bucket === "optimizable" ? values.optimizable : values.safeToClean) as number | undefined;
    const local = { ...values, row, key, bytes };
    const where = render(statusView, itemAt, ["where"], local).where as Array<{ title: string; bytes: number }>;
    return { bytes, where };
  };
  return {
    ...values,
    total,
    search: values.placeholder as string,
    optimizablePane: pane("optimizable"),
    safeToCleanPane: pane("rebuildable"),
  } as Record<string, unknown> & {
    total: ReturnType<typeof mintSaved.diskTotal>;
    search: string;
    safeToClean?: number;
    optimizablePane: { bytes?: number; where: Array<{ title: string; bytes: number }> };
    safeToCleanPane: { bytes?: number; where: Array<{ title: string; bytes: number }> };
  };
}
