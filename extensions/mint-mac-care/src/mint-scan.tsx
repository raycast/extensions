import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  environment,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { getProgressIcon, showFailureToast, usePromise } from "@raycast/utils";
import { join } from "node:path";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { appearanceNow } from "./appearance";
import { MintCLIVersion, formatCompact, openMint, plural, processRuns, runMintSurface, whyAndWhere } from "./mint-cli";
import { Bucket, BucketKey, DiskScan, Entry, OptimizePresent, OptimizeScan, bucketsOf, chipOf } from "./mint-panes";
import { autoCareSupported, diskRows } from "./mint-care";
import { COULD_NOT_FINISH } from "./mint-model";
import type { AutoCareJSON } from "./mint-model";
import { AutoCareAction, ownKey } from "./mint-actions";
import { MissingMint } from "./missing-mint";
import { devHeap } from "./dev-heap";
import { useMintCLI } from "./use-mint-cli";
import { newProgressToken, useMintProgress } from "./use-progress";
import type { Progress } from "./use-progress";
import { useStrike } from "./use-strike";
import { usePlanWall } from "./plan-wall";
import { keepLookAfter, keepLookOf } from "./agents-optimize";
import { expectedDuration } from "./use-wait";
import {
  CLEAN_PACE_KEY,
  OPTIMIZE_KEY,
  OPTIMIZE_RUN_KEY,
  SCAN_KEY,
  alreadyGoing,
  liveLook,
  lookRequest,
  optimizeCopies,
  sendClean,
} from "./free-disk-steps";
import {
  answerToKeep,
  canActOn,
  copiesActionable,
  copiesToKeep,
  looksAgain,
  mintScannedSince,
  optimizableFigure,
  pageOptimizable,
  scanTimeOf,
} from "./recent-answer";
import {
  FREE_DISK_ANSWER,
  dropKeptCopies,
  forgetLookRun,
  forgetRecent,
  keepDiskRun,
  keepRecent,
  keepSaved,
  lastRunEnded,
  optimizableLeft,
  lookAnswerFile,
  raycastScanAt,
  readDiskRun,
  readKeptSaved,
  readRecent,
  readText,
  runAnswerFile,
  settleDiskRun,
  writtenAt,
} from "./recent-store";
import { readListedBefore, readOlderScan, savedPastItsDay, vanishedRows } from "./older-scan";
import { useMintChanges } from "./use-mint-changes";
import { lastCopiesLook, lastMintScan, lastScanStamp, savedGroupsAt } from "./mint-saved";
import { DiskRun, RunOutcome, RunPhase, cleanOutcome, expectedCleanSeconds, runLatch, runPhase } from "./disk-run";
import { runFraction } from "./progress-estimate";
import {
  NO_SESSIONS,
  allTickedOf,
  canTick,
  catchingUp,
  chooseSection,
  cleanPlan,
  copiesLookKey,
  createFeed,
  freeDiskStatus,
  keptCopies,
  keptGivesWay,
  keptOnOpen,
  keptUse,
  listedSource,
  nextSessions,
  otherCommandsScan,
  planQuestion,
  freeDiskRequest,
  sectionsOf,
  sessionFor,
  shownScanAt,
  tickAll,
  toggleTick,
} from "./free-disk-list";
import type {
  CopiesLook,
  DiskSessionEvent,
  DiskSessions,
  DiskSource,
  Feed,
  FreeDiskAnswer,
  Part,
  Section,
  Ticks,
} from "./free-disk-list";
import {
  SCAN_ROW,
  bucketMessage,
  chooseLine,
  diskLine,
  footerPicture,
  freeDiskTotal,
  leftRow,
  marksOf,
  messagePicture,
  moreToGo,
  paneActions,
  paneBanner,
  paneFacts,
  paneHead,
  picturesMarkdown,
  rowsMarkdown,
  scanPicture,
  scanSummary,
} from "./free-disk-panes";
import type { Fact, PageFigure, PaneAction, PaneKey, RowIcons } from "./free-disk-panes";
import { diskProbe, iconKeyOf, knownIcons, loadIcons } from "./free-disk-icons";
import { figureMarkdown, figureRows, nowBytes, rowActions, sourceRow } from "./free-disk-figures";
import type { FigureCache } from "./free-disk-figures";
import { ChooseParts } from "./free-disk-parts";
import { readDiskSizes } from "./free-disk-read";
import { SECTION_NOTES, SPLIT, partsOfSource, rowID, sameOwner, sourceSections } from "./free-disk-sources";

type Receipt = { bytes: number; text: string };
/** One run on one group while it goes: what it is removing, when it started, and how long one like it takes. */
type Run = { key: BucketKey; verb: string; ids: string[]; bytes: number; startedAt: number; expected: number };
/**
 * Mint's last Scan as rows Raycast can act on (Mint 1.2.4, `disk.saved`): the person's Scan or Mint's hourly look,
 * with a session `disk.clean` takes. `available` is false when Mint has none from the last day. `stamp` is the
 * `last-scan.json` it came from (`lastScanStamp`, read before asking).
 */
type DiskSaved = Partial<DiskScan> & { available: boolean; savedAt?: string; stamp?: string; askedAt?: number };

/** Which of Free Disk's two looks are running: the Disk Scan (Safe to clean, Yours) and the copies look (Optimizable). */
type Look = { disk: boolean; copies: boolean };
/** AI Conversations, where Mint makes conversations smaller; Raycast refuses when that command is turned off. */
async function openConversations(): Promise<void> {
  try {
    await launchCommand({ name: "mint-conversations", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "AI Conversations did not open" });
  }
}

/** Choose Items… from a bucket; with ⇧, every item of it. */
const TICK_KEY: Keyboard.Shortcut = { modifiers: ["cmd"], key: "t" };
const TICK_ALL_KEY: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "t" };

/** What Mac Status asks for when it opens Free Disk at a group: that bucket selected. */
type FreeDiskLaunch = { bucket?: BucketKey };

export default function Command(props: LaunchProps<{ launchContext?: FreeDiskLaunch }>) {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <FreeDisk cli={resolution.path} version={resolution.version} launch={props.launchContext} />;
}

/**
 * Free Disk in two panes (Yukun approved the canvas on 2026-11-23: "Yes, build it"): on the left the Scan row and the
 * buckets in the Disk page's order, each with its size and how many are chosen; on the right the selected bucket
 * painted whole, every item with its tick, and its facts under it. ↵ cleans the bucket's chosen items; Choose Items…
 * (⌘T) lists them to tick; ⌘R scans again. What Mint's last Scan found is listed at once, and nothing looks by itself.
 */
function FreeDisk({ cli, version, launch }: { cli: string; version: MintCLIVersion; launch?: FreeDiskLaunch }) {
  // The row whose pane is shown: the bucket Mac Status opened ("Open Safe to Clean"), else the Scan row.
  const [selected, setSelected] = useState<string>(launch?.bucket ?? SCAN_ROW);
  const { push } = useNavigation();
  const appearance = appearanceNow();
  const grouped = version.capabilities?.includes("surface.groups.v1") ?? false;
  // Mint 1.1.3: Optimizable's two halves, as the app's Disk page lists them.
  const bothHalves = version.capabilities?.includes("surface.optimizable.v1") ?? false;
  // Mint 1.2.4: its last Scan comes with rows ↵ can clean at once; Mint asks each one again before it acts.
  const savedRows = version.capabilities?.includes("surface.saved.v1") ?? false;
  // A look an earlier opening started, followed here (2026-11-23 08:32: back from Mac Status, Safe to clean's Scan
  // at 14% had ended with the view and ↵ started it again from 0%).
  const [followed] = useState(() => ({ disk: liveLook("disk"), copies: liveLook("copies") }));
  const tokens = useRef({
    disk: followed.disk?.token ?? newProgressToken(),
    copies: followed.copies?.token ?? newProgressToken(),
  });
  const lookStarts = useRef<{ disk?: number; copies?: number }>({
    disk: followed.disk?.startedAt,
    copies: followed.copies?.startedAt,
  });
  const pageOptions = bothHalves ? { includeExactDuplicates: true, includeSimilarPhotos: true } : {};
  // Free Disk never scans on open (Yukun, 2026-11-13: "我一进来以后，它就从头开始扫？"): it lists Raycast's own last
  // answer or Mint's last Scan, and looks at a group when the person asks (↵ on its row, ⌘R every group).
  const keptKey = `${FREE_DISK_ANSWER}:${bothHalves ? 2 : 1}`;
  // Optimizable's look kept alone, when its opening had no Scan of its own to keep it with (round 9, VM walk 4 F1).
  const copiesKey = copiesLookKey(keptKey);
  // A clean an earlier opening started (2026-11-23): followed here until Mint's answer is in, its rows never offered
  // again meanwhile.
  const [restored] = useState(() => readDiskRun());
  const [restoredPhase] = useState(() =>
    restored ? { run: restored, phase: runPhase(restored, Date.now(), readText, processRuns) } : undefined,
  );
  // Raycast's own last answer for its hour, less what a clean since took out of it (VM walk 3 12-03 W3-DA: a move
  // forgot it, and with no Scan of Mint's own Free Disk had nothing to list). Never one from before a clean that did not
  // take its rows out (review 12-03 C-F2), nor while a clean of an earlier opening still runs.
  // Held back while that clean runs, it is read again when the clean ends (`follow`).
  const [opened, setOpened] = useState(() =>
    keptOnOpen(readRecent<FreeDiskAnswer>(keptKey), lastRunEnded(), restoredPhase, Date.now()),
  );
  // It is acted on while Mint holds its session: 14 minutes from its Scan, and only with a session left to send.
  // Not once Mint has scanned since (in the app, or its hourly look): that Scan is asked for and listed instead.
  const [openedActs, setOpenedActs] = useState(() =>
    Boolean(
      opened &&
      canActOn(opened) &&
      opened.data.disk.sessionID &&
      !(savedRows && mintScannedSince(opened.at, lastMintScan()?.at)),
    ),
  );
  // Optimizable's look an earlier opening kept alone (`copiesToKeep`): listed for its hour as the kept answer's copies
  // are, and let go by ⌘R as the kept answer is, and once this opening's own look at Optimizable answers (round 11, VM
  // walk 5 F2: a state held it, beside the newer answer, until the view closed). Read once, held by this box only.
  const [keptAlone] = useState(() => ({ current: readRecent<CopiesLook>(copiesKey) }));
  // The menu bar's own figure from Mint's last Scan (hourly ones included): its age when nothing else is listed.
  const [menuBar, setMenuBar] = useState(() => lastMintScan());
  const [page, setPage] = useState(() => savedGroupsAt());
  const [leftThere, setLeftThere] = useState(() => optimizableLeft());
  const kept = useRef(opened);
  // ↵ on one group asks only that group's look (2026-11-20): Optimizable never rescans the disk, and a Scan for Safe
  // to clean or Yours never redoes the copies. ⌘R asks both.
  const [look, setLook] = useState<Look>({ disk: Boolean(followed.disk), copies: Boolean(followed.copies) });
  // When this opening's Scan answered: Mint holds its session 15 minutes from then, not from when it was kept.
  const scanDoneAt = useRef(0);
  // This opening's last Scan answer: still listed, with its session, when a later Scan stops (usePromise keeps no
  // answer after an error).
  const lastScan = useRef<DiskScan | undefined>(undefined);
  // When this opening's copies look answered: with the Scan's, the first row's "Scan finished just now".
  const copiesDoneAt = useRef(0);
  // The session `disk.clean` takes for each answer here, as Mint left it (`nextSessions`); a ref too, so the second
  // part of one ↵ takes the session the first left.
  const sessionsRef = useRef<DiskSessions>(
    opened && openedActs
      ? nextSessions(NO_SESSIONS, { kind: "kept", sessionID: opened.data.disk.sessionID })
      : NO_SESSIONS,
  );
  const [sessions, setSessions] = useState(sessionsRef.current);
  const updateSessions = (event: DiskSessionEvent) => {
    sessionsRef.current = nextSessions(sessionsRef.current, event);
    setSessions(sessionsRef.current);
  };
  const [run, setRun] = useState<Run | undefined>();
  const [receipts, setReceipts] = useState<Partial<Record<BucketKey, Receipt>>>({});
  // Mint's answers are single-use: the copies one is spent by an Optimize.
  const [copiesSpent, setCopiesSpent] = useState<string | undefined>();
  // The person's ticks and unticks, by bucket and path, so a new Scan keeps them; every other row keeps the Disk
  // page's tick (`isTicked`).
  const [ticks, setTicks] = useState<Ticks>(new Map());
  // What is listed now, for an open Choose Items… (`createFeed`): written after each render.
  const chooseFeed = useRef(createFeed<Section[]>([]));
  const strike = useStrike();
  // When Mint last looked at copies: the Disk page's Optimizable figure from before it is not shown as Mint's answer.
  const [copiesAt, setCopiesAt] = useState(() => lastCopiesLook());
  // The clean whose answer this view has shown, so it is shown once.
  const shownRun = useRef<string | undefined>(undefined);
  // One ↵ at a time (`free`).
  const freeing = useRef(runLatch());
  // Redraws a run's bar between Mint's reports.
  const [, setBeat] = useState(0);
  // The plan wall (2026-11-10): where Mint holds a run back for the week's free allowance.
  const wall = usePlanWall(cli);
  // Auto Care's state for each bucket's facts (`autocare.list`, read-only), on a Mint that has it.
  const care = usePromise(
    async (path: string) => runMintSurface<AutoCareJSON>(path, { action: "autocare.list" }, 30_000),
    [cli],
    { execute: autoCareSupported(version.appVersion) },
  );
  const careRows = useMemo(() => diskRows(care.data), [care.data]);
  // The row pages drawn so far, by what each shows (`rowsMarkdown`).
  const pageCache = useRef(new Map<string, string>());
  const figures = useRef<FigureCache>(new Map());
  // How long the selected bucket's pane was at the last render, for `devHeap` only (`ray develop`).
  const paneBytes = useRef(0);
  // What each row's path is, read once (`free-disk-icons.ts`).
  const probe = useRef(diskProbe());
  const ends = { present: useRef<AbortController>(undefined), saved: useRef<AbortController>(undefined) };
  // Mint's last Scan, asked once on open when Raycast holds no answer Mint still keeps (no Scan runs for it), and
  // again when a clean this view followed from an earlier opening ends: Mint has pruned it by then. Asked beside
  // another command's kept answer too (Get Back Space's Scan, round 14): Mint listed its Keep for no person, and Mint's
  // last Scan, asked by Free Disk, lists it as Free Disk's own Scan does (`keptGivesWay`).
  const [askSaved] = useState(() => savedRows && (!openedActs || otherCommandsScan(opened)));
  // What `disk.saved` listed last, when `last-scan.json` is still the file it came from: listed at once, since Mint
  // takes 2 to 7 s to answer (2026-11-23: ↵ in that wait started a new Scan, and the 45 rows were never listed).
  // Not once that file is past its day: Mint answers nothing for it, and it is shown as the older Scan it is (`older`).
  const [pastItsDay] = useState(() => savedPastItsDay());
  const [keptSaved] = useState(() => (askSaved && !pastItsDay ? readKeptSaved<DiskSaved>(lastScanStamp()) : undefined));
  // A clean asked for before Mint's session is in waits for it.
  const sessionWaiters = useRef<Array<(answer: string | undefined) => void>>([]);
  const settleWaiters = (answer: string | undefined) => {
    const waiting = sessionWaiters.current;
    sessionWaiters.current = [];
    for (const resolve of waiting) resolve(answer);
  };
  const saved = usePromise(
    async (path: string) => {
      const askedAt = Date.now();
      const stamp = lastScanStamp();
      const answer = await runMintSurface<DiskSaved>(
        path,
        freeDiskRequest({ action: "disk.saved" }),
        60_000,
        ends.saved.current?.signal,
      );
      return { ...answer, stamp, askedAt };
    },
    [cli],
    {
      execute: askSaved,
      abortable: ends.saved,
      onData: (result) => {
        const answer = result.available ? result.sessionID : undefined;
        updateSessions({ kind: "saved", sessionID: answer, askedAt: result.askedAt });
        keepSaved(result.stamp, result);
        settleWaiters(answer);
      },
      onError: () => settleWaiters(undefined),
    },
  );
  // Asks Mint's last Scan again (`revalidate` asks whatever `execute` says), for a clean an earlier opening started.
  const askSavedAgain = useRef(saved.revalidate);
  askSavedAgain.current = saved.revalidate;

  // The Disk page's own Scan (DiskTabView.mainWindowDiskScanOptions, `.deep`): similar photos join Yours, and an exact
  // copy offered to share is left out of the rows by disk.optimize.present, so it is counted once.
  const scan = usePromise(
    async (path: string, token: string) =>
      lookRequest<DiskScan>(
        "disk",
        path,
        token,
        freeDiskRequest({ action: "disk.scan", progressToken: token, ...pageOptions }),
        SCAN_KEY,
      ),
    [cli, tokens.current.disk],
    {
      execute: look.disk,
      onData: (result) => {
        scanDoneAt.current = writtenAt(lookAnswerFile(tokens.current.disk)) ?? Date.now();
        lastScan.current = result;
        updateSessions({ kind: "scanAnswered", sessionID: result.sessionID, seenAt: Date.now() });
      },
    },
  );
  const copies = usePromise(
    async (path: string, token: string) =>
      lookRequest<OptimizeScan>(
        "copies",
        path,
        token,
        { action: "disk.optimize.scan", progressToken: token, ...(bothHalves ? { includeCompressions: true } : {}) },
        OPTIMIZE_KEY,
      ),
    [cli, tokens.current.copies],
    {
      execute: look.copies,
      onData: () => {
        copiesDoneAt.current = writtenAt(lookAnswerFile(tokens.current.copies)) ?? Date.now();
      },
    },
  );
  // A look's answer is shown here: the next opening no longer follows it.
  useEffect(() => {
    if (scan.data || scan.error) forgetLookRun("disk", tokens.current.disk);
  }, [scan.data, scan.error]);
  useEffect(() => {
    if (copies.data || copies.error) forgetLookRun("copies", tokens.current.copies);
    if (!copies.data) return;
    // This opening's look at Optimizable is the newest: the copies kept from earlier openings are let go, so the view
    // holds one of Mint's answers about copies, not two (round 11, VM walk 5 F2). The kept Disk rows stay.
    keptAlone.current = undefined;
    if (opened?.data.copies) {
      const rows = { ...opened, data: { disk: opened.data.disk } };
      if (kept.current === opened) kept.current = rows;
      setOpened(rows);
    }
  }, [copies.data, copies.error]);
  // Forecast each request from its own recent duration, from when it started (an earlier opening's too).
  const diskProgress = useMintProgress(tokens.current.disk, scan.isLoading, SCAN_KEY, lookStarts.current.disk);
  const copiesProgress = useMintProgress(
    tokens.current.copies,
    copies.isLoading,
    OPTIMIZE_KEY,
    lookStarts.current.copies,
  );
  // Mint's last Scan: its answer, else the one kept from the same `last-scan.json`. It stays listed while a Scan of
  // Raycast's own runs, until that Scan's rows land.
  const savedAnswer = saved.data ?? keptSaved;
  const savedDisk: DiskScan | undefined = useMemo(
    () =>
      savedAnswer?.available && savedAnswer.sessionID && savedAnswer.sections
        ? {
            sessionID: savedAnswer.sessionID,
            notice: savedAnswer.notice,
            sections: savedAnswer.sections,
            keep: savedAnswer.keep,
          }
        : undefined,
    [savedAnswer],
  );
  // Mint's last Scan is on its way and nothing of it is kept: nothing is offered meanwhile. Not beside a kept answer
  // Mint still holds (round 14): its rows are listed and acted on at once, as before.
  const reading = askSaved && saved.isLoading && !savedAnswer && !openedActs && !pastItsDay;
  const scanAnswer = scan.data ?? lastScan.current;
  // Raycast's own answer, as this opening found it (`keptUse`): acted on while Mint holds its session (the one it was
  // opened with, then the one a clean left); for the rest of its hour shown, unless Mint's last Scan is the same look or
  // a newer one, and ↵ scans again. Mint's last Scan counts once it has answered, asked again after a clean too (Codex
  // review 12-03 R4-3: an older one was listed over it).
  // Another command's kept answer (Get Back Space's Scan) gives way to Mint's last Scan of the same look once it answers,
  // so Keep lists what the person may remove without ⌘R (round 14, `keptGivesWay`).
  const keptHow = keptUse({
    now: Date.now(),
    at: opened?.at,
    session: openedActs ? sessions.kept || undefined : undefined,
    saved: savedAnswer
      ? savedDisk
        ? { at: savedAnswer.savedAt ? scanTimeOf(Date.parse(savedAnswer.savedAt), menuBar?.at) : undefined }
        : "none"
      : !askSaved || saved.error
        ? "none"
        : "asking",
    givesWay: keptGivesWay({
      kept: opened,
      session: sessions.kept,
      savedAskedAt: savedAnswer?.askedAt,
      runEnded: lastRunEnded(),
    }),
  });
  const liveKept = kept.current && kept.current === opened && keptHow ? kept.current : undefined;
  const keptActs = keptHow === "act";
  // Which Disk answer is listed (`listedSource`): this opening's Scan, unless Mint's last Scan was asked after it
  // answered (after a clean, it holds what is left); without one, Raycast's kept answer when `keptHow` lists it, else
  // Mint's last Scan.
  const source: DiskSource | undefined = listedSource({
    scan: Boolean(scanAnswer),
    saved: Boolean(savedDisk),
    savedLive: Boolean(savedDisk && saved.data),
    kept: Boolean(liveKept),
    sessions,
  });
  // Nothing newer to list: the last Scan there was, shown with its age and never acted on (`older-scan.ts`). Not while a
  // clean of an earlier opening is followed: its rows would be listed as if they were still there.
  // While Mint reads its newer Scan, what was listed before it, the same way.
  const showOlder = savedRows && !source && !restored;
  const older = useMemo(
    () => (!showOlder ? undefined : reading ? readListedBefore(keptKey) : readOlderScan(keptKey)),
    [showOlder, reading, keptKey],
  );
  const savedListed = source === "saved" && saved.data?.available ? saved.data.sessionID : undefined;
  // Once Mint's last Scan is listed in place of another command's kept answer, that answer leaves this opening's list
  // (its copies stay, `kept`): Mint's rows carry ids of their own, so after a clean here it would list a row that went
  // (R4-1).
  useEffect(() => {
    if (source === "saved" && otherCommandsScan(opened)) setOpened(undefined);
  });
  // The rows the copies are presented against: the listed answer's, else none, and Mint reads its own last Scan
  // (`last-scan.json`), as the Disk page does.
  const presentDisk =
    savedListed ?? scanAnswer?.sessionID ?? (saved.data?.available ? saved.data.sessionID : undefined);
  const present = usePromise(
    async (path: string, copiesSession: string, diskSession: string) =>
      runMintSurface<OptimizePresent>(
        path,
        {
          action: "disk.optimize.present",
          sessionID: copiesSession,
          ...(diskSession ? { diskSessionID: diskSession } : {}),
        },
        60_000,
        ends.present.current?.signal,
      ),
    [cli, copies.data?.sessionID ?? "", presentDisk ?? ""],
    { execute: bothHalves && Boolean(copies.data?.sessionID), abortable: ends.present },
  );
  const partitioned = !bothHalves || Boolean(present.data || present.error);
  // AI Agents and Mint Insights count this look too, each tool's part of it (`keepLookOf`).
  useEffect(() => {
    if (!copies.data || !partitioned || copiesSpent === copies.data.sessionID) return;
    keepLookOf({ copies: copies.data, present: present.data, at: copiesDoneAt.current || Date.now() });
  }, [copies.data, present.data, partitioned, copiesSpent]);
  // What the next opening lists at once (`answerToKeep`): never a Scan whose session a clean spent, nor one from
  // before the last clean's end (review 12-03 C-F2: a change of the copies after a clean wrote the pre-clean Scan back).
  useEffect(() => {
    const spent = Boolean(copies.data) && copiesSpent === copies.data?.sessionID;
    const next = answerToKeep({
      at: scanDoneAt.current || Date.now(),
      disk: scan.data,
      copies: copies.data,
      present: present.data,
      partitioned,
      diskSession: sessionsRef.current.scan,
      copiesSpent: spent,
      runEnded: lastRunEnded(),
    });
    if (next) {
      kept.current = next;
      keepRecent(keptKey, next);
      // The Scan kept now is the newer answer: a look kept alone before it no longer stands (`keptCopies`). Forgotten
      // without reading it back (round 11, F2: the read parsed the whole look again to see whether it held copies).
      forgetRecent(copiesKey);
      return;
    }
    // Optimizable looked at alone, with no Scan here to keep it with (round 9, VM walk 4 F1): kept in its own record,
    // and the older copies of the kept answer go, so the copies are held once. No Disk row is written here.
    const alone = copiesToKeep({
      at: copiesDoneAt.current || Date.now(),
      scanned: Boolean(scan.data),
      copies: copies.data,
      present: present.data,
      partitioned,
      copiesSpent: spent,
    });
    if (!alone) return;
    dropKeptCopies();
    const keptNow = keepRecent(copiesKey, alone);
    devHeap("kept", { key: copiesKey, kept: keptNow });
  }, [keptKey, copiesKey, scan.data, copies.data, present.data, partitioned, copiesSpent]);
  // Its copies are listed for the hour (2026-11-23, "一个小时之内的扫描结果 … 直接显示"): Mint keeps no copies of
  // its own a read can list, and after 15 minutes ↵ looks at them again before anything is optimized.
  const hourKept = kept.current && !looksAgain(kept.current) ? kept.current : undefined;
  const disk =
    source === "scan"
      ? scanAnswer
      : source === "saved"
        ? savedDisk
        : source === "kept"
          ? liveKept?.data.disk
          : older?.disk;
  // A Disk Scan alone leaves kept copies out: they were presented against rows this Scan replaces.
  const diskOnly = look.disk && !look.copies;
  // Optimizable's kept copies: the kept answer's or the look kept alone, the newer one for its hour (`keptCopies`,
  // round 9). Mac Status counts the same.
  const copiesKept = keptCopies({ kept: hourKept, alone: keptAlone.current, now: Date.now() });
  const copiesAnswer = copies.data ?? (diskOnly ? undefined : copiesKept?.copies);
  const partition = present.data ?? (diskOnly ? undefined : copiesKept?.present);
  // Mint holds the copies session 15 minutes from its answer, in this opening too (review 12-03 C-F19); kept copies
  // from when they were found.
  const copiesLive = copiesActionable({
    answeredAt: copies.data ? copiesDoneAt.current || Date.now() : undefined,
    keptAt: copiesKept?.at,
  });
  // Every row Mint answered, Keep's read-only ones too (2026-11-23: 22 of 1,044 were missing).
  const buckets = useMemo(
    () => bucketsOf(disk, copiesAnswer, grouped, partition, true),
    [disk, copiesAnswer, grouped, partition],
  );
  // Each row's icon as the Disk page wears it (its app, a folder, its file type): macOS draws each face once, kept
  // under the extension's support folder; a row wears a glyph of the same kind until then.
  const iconKeys = useMemo(() => {
    const keys = new Map<string, string>();
    for (const bucket of buckets)
      for (const entry of bucket.entries) keys.set(entry.id, iconKeyOf(entry, probe.current));
    return keys;
  }, [buckets]);
  const [iconImages, setIconImages] = useState<ReadonlyMap<string, string>>(() => knownIcons());
  useEffect(() => {
    let live = true;
    loadIcons(iconKeys.values(), join(environment.supportPath, "row-icons"))
      .then((images) => {
        if (live) setIconImages((before) => (images.size === before.size ? before : images));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [iconKeys]);
  // What the offered files take now, and the AI conversations Mint can make smaller: read from Mint's own files, again
  // when a look has answered. Neither is needed to list or free anything: without them the pictures say less.
  // When that look was made only says when to read again.
  const sizes = usePromise(
    async (_lookedAt?: number, session?: string) =>
      readDiskSizes(copiesAnswer?.sessionID === session ? copiesAnswer?.items : undefined),
    [copiesAt, copiesAnswer?.sessionID],
    { onError: () => undefined },
  );
  const conversations = sizes.data?.conversations;
  const rowIcons: RowIcons = useMemo(() => ({ keys: iconKeys, images: iconImages }), [iconKeys, iconImages]);
  // When the rows listed were found: this opening's Scan, Mint's last Scan (its Scan's time, not the save a clean
  // makes), or Raycast's kept one.
  const listedAt =
    disk === scanAnswer && scanAnswer
      ? scanDoneAt.current || undefined
      : disk === savedDisk && savedAnswer?.savedAt
        ? scanTimeOf(Date.parse(savedAnswer.savedAt), menuBar?.at)
        : disk && liveKept
          ? liveKept.at
          : disk && older
            ? older.at
            : !disk && copiesAnswer && (copiesKept ?? hourKept)
              ? (copiesKept ?? hourKept)?.at
              : undefined;
  // Every place that says "Last Scan" says it of what is listed; with nothing listed, there is no Scan to show (W3-DA).
  // It is the newest Scan, Mint's or one Raycast asked for (round 15), as Mac Status says it.
  // While Mint's newer Scan is read, the rows keep their own time and the bar runs.
  const listedTime = shownScanAt(
    Boolean(disk || copiesAnswer),
    listedAt,
    menuBar?.at,
    raycastScanAt(),
    saved.isLoading,
  );

  /** ↵ on a group with nothing known, or after a run emptied it: that group's look only (2026-11-20). */
  const scanGroup = (key: BucketKey) =>
    lookAgain(key === "optimizable" ? { disk: false, copies: true } : { disk: true, copies: false });

  /** ⌘R: both looks. */
  const rescan = () => lookAgain({ disk: true, copies: true });

  // A new look: the token's change starts it (no revalidate, which ran a second one on the old token).
  const lookAgain = (parts: Look) => {
    // Mint's last Scan and its session stay while the Scan runs: its rows stay listed, and they are what is listed
    // again if the Scan stops (review 12-03 C-F10). A late answer of it never replaces the Scan's (`listedSource`).
    if (parts.disk) updateSessions({ kind: "scanStarted" });
    if (parts.copies) setCopiesSpent(undefined);
    tokens.current = {
      disk: parts.disk ? newProgressToken() : tokens.current.disk,
      copies: parts.copies ? newProgressToken() : tokens.current.copies,
    };
    lookStarts.current = {
      disk: parts.disk ? undefined : lookStarts.current.disk,
      copies: parts.copies ? undefined : lookStarts.current.copies,
    };
    // Raycast's kept answer stays listed only for the half that is not looked at again; so does the look kept alone.
    if (parts.disk && parts.copies) {
      kept.current = undefined;
      keptAlone.current = undefined;
    }
    // The strike marks stay: a row a run took stays gone for this opening, from the answer listed while the Scan runs
    // and again if it stops (Codex review 12-03 R4-1: the marks were cleared here, and the moved row came back). Mint
    // gives every row a new id at each look, so a newer answer never carries one of them. One id per row taken.
    setReceipts({});
    setLook((current) => ({ disk: current.disk || parts.disk, copies: current.copies || parts.copies }));
  };

  /** How long a clean of `rows` rows is expected to take, from recent cleans: its bar's forecast. */
  const cleanExpected = (rows: number) => expectedCleanSeconds(rows, expectedDuration(CLEAN_PACE_KEY, 45));

  // A clean an earlier opening started: its rows are struck as Mint names them, its bar moves, nothing is offered
  // until it ends; then what came back, and Mint's last Scan as the clean left it.
  useEffect(() => {
    if (!restored) return;
    const follow = (phase: RunPhase, seenRunning: boolean) => {
      if (shownRun.current === restored.token) return;
      shownRun.current = restored.token;
      // The answer kept for the next opening loses what it removed (`keptAfterRun`), once: the
      // opening that sent it may have settled it first (`settleOnce`).
      if (readDiskRun()?.token === restored.token) settleDiskRun(restored, phase);
      const outcome =
        phase.phase === "ended" ? cleanOutcome(restored.rows, phase.answer, restored.permanent) : undefined;
      strike.end(outcome?.done ?? [], () => {
        setRun(undefined);
        if (outcome) setReceipts((current) => ({ ...current, [restored.key]: outcome.receipt }));
      });
      // The rows listed while it ran were Mint's Scan from before it: ask for what is left now.
      if (seenRunning) {
        updateSessions({ kind: "pruned" });
        if (savedRows) void askSavedAgain.current().catch(() => undefined);
        // Raycast's kept answer was held back while the clean ran: what the clean left of it is listed now, read as an
        // opening reads it (Codex review 12-03 R4-2: it came only after a close and a reopen). Not over a Scan that
        // answered here meanwhile.
        if (!kept.current) {
          const now = Date.now();
          const left = keptOnOpen(readRecent<FreeDiskAnswer>(keptKey), lastRunEnded(), undefined, now);
          const acts = Boolean(left && canActOn(left, now) && left.data.disk.sessionID);
          kept.current = left;
          setOpened(left);
          setOpenedActs(acts);
          if (left && acts) updateSessions({ kind: "kept", sessionID: left.data.disk.sessionID });
        }
      }
      if (outcome?.problem) void showToast({ style: Toast.Style.Failure, title: outcome.problem });
      if (phase.phase === "refused") {
        void showToast({ style: Toast.Style.Failure, title: COULD_NOT_FINISH, message: phase.message });
      }
    };
    const first = runPhase(restored, Date.now(), readText, processRuns);
    if (first.phase !== "running") {
      follow(first, false);
      return;
    }
    setRun({
      key: restored.key,
      verb: restored.verb,
      ids: restored.rows.map((row) => row.id),
      bytes: restored.rows.reduce((sum, row) => sum + row.bytes, 0),
      startedAt: restored.startedAt,
      expected: cleanExpected(restored.rows.length),
    });
    strike.begin(restored.rows.length, restored.token);
    const timer = setInterval(() => {
      const now = runPhase(restored, Date.now(), readText, processRuns);
      if (now.phase === "running") return;
      clearInterval(timer);
      follow(now, true);
    }, 1_000);
    return () => clearInterval(timer);
  }, []);

  // Rows whose file has gone since the listed Scan leave the list: a clean in Mint takes nothing out of what Raycast
  // kept.
  useEffect(() => {
    if (disk) strike.vanish(vanishedRows(disk));
  }, [disk]);

  // Mint scanned or cleaned while this is open: its new Scan takes the place of the one listed, in place.
  useMintChanges(Boolean(run) || strike.active || scan.isLoading || saved.isLoading, ({ own, scan: rows }) => {
    // Optimizable's figure is the Disk page's until Free Disk looks at copies itself (VM walk 9: 3.1 GB stayed, 4.7 GB).
    setPage(savedGroupsAt());
    setLeftThere(optimizableLeft());
    setCopiesAt(lastCopiesLook());
    if (!rows) return;
    const mint = lastMintScan();
    const scanned = mintScannedSince(Math.max(scanDoneAt.current, opened?.at ?? 0, menuBar?.at ?? 0), mint?.at);
    if (own && !scanned) return;
    setMenuBar(mint);
    if (disk) strike.vanish(vanishedRows(disk));
    if (!savedRows || !(scanned || source === "saved" || !source)) return;
    if (scanned) setOpenedActs(false);
    void askSavedAgain.current().catch(() => undefined);
  });

  // The bar moves between Mint's reports (a look's share redraws with its progress); otherwise the first row's age
  // ("just now", "3 min ago") moves on every 15 seconds.
  useEffect(() => {
    const timer = setInterval(() => setBeat((beat) => beat + 1), run ? 500 : 15_000);
    return () => clearInterval(timer);
  }, [run]);

  /**
   * One run on one group: its rows are struck as Mint finishes each (Mint 1.0.81 says which) or, on an older Mint,
   * when it answers. Settles once the last struck row has folded away, so the next part of the same ↵ starts then.
   * True when the run went through.
   */
  async function act(
    bucket: Bucket,
    entries: Entry[],
    verb: string,
    request: (token: string) => Promise<RunOutcome>,
    token = newProgressToken(),
    expected = 60,
  ): Promise<boolean> {
    const ids = entries.flatMap((entry) => entry.ids);
    const bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
    setRun({ key: bucket.key, verb, ids, bytes, startedAt: Date.now(), expected });
    strike.begin(ids.length, token);
    try {
      const { done, receipt, problem, held, heldBytes } = await request(token);
      await new Promise<void>((resolve) =>
        strike.end(done, () => {
          setRun(undefined);
          setReceipts((current) => ({ ...current, [bucket.key]: receipt }));
          resolve();
        }),
      );
      if (problem) await showToast({ style: Toast.Style.Failure, title: problem });
      // What Mint held back, not the whole selection (review 12-03 C-F9).
      if (held) {
        wall.held(heldBytes);
        return false;
      }
      return true;
    } catch (error) {
      await new Promise<void>((resolve) =>
        strike.end([], () => {
          setRun(undefined);
          resolve();
        }),
      );
      if (await wall.refused(bytes)) return false;
      await showToast({
        style: Toast.Style.Failure,
        title: COULD_NOT_FINISH,
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  const optimizeEntries = (bucket: Bucket, chosenEntries: Entry[]) =>
    act(
      bucket,
      chosenEntries,
      "Optimizing",
      async (progressToken) => {
        // The copies kept for the next opening are spent, the look kept alone too (`optimizeCopies`); its Disk Scan
        // stays, since an Optimize removes no file.
        setCopiesSpent(copiesAnswer?.sessionID);
        const look = {
          copies: copiesAnswer!,
          present: partition,
          at: copiesDoneAt.current || copiesKept?.at || Date.now(),
        };
        const outcome = await optimizeCopies({
          cli,
          copies: look.copies,
          present: look.present,
          itemIDs: chosenEntries.flatMap((entry) => entry.ids),
          progressToken,
          copiesKey,
        });
        keepLookAfter(look, outcome.done);
        setLeftThere(optimizableLeft());
        return outcome;
      },
      undefined,
      expectedDuration(OPTIMIZE_RUN_KEY, 30),
    );

  /**
   * Mint's session for a clean of the listed rows: the one in hand, or, for Mint's last Scan listed from what was kept,
   * the one `disk.saved` is about to answer with (the same `last-scan.json`). None when it was spent.
   */
  const sessionForClean = async (): Promise<{ source: DiskSource; sessionID: string } | undefined> => {
    if (!source) return undefined;
    const inHand = sessionFor(source, sessionsRef.current, keptActs);
    if (inHand) return { source, sessionID: inHand };
    if (source !== "saved" || inHand !== undefined || !saved.isLoading) return undefined;
    // Draft words for Yukun.
    const toast = await showToast({ style: Toast.Style.Animated, title: "Reading Mint's last Scan…" });
    const answer = await Promise.race([
      new Promise<string | undefined>((resolve) => sessionWaiters.current.push(resolve)),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 60_000)),
    ]);
    await toast.hide();
    return answer ? { source: "saved", sessionID: answer } : undefined;
  };

  const clean = async (bucket: Bucket, entries: Entry[], permanent: boolean): Promise<boolean> => {
    const held = await sessionForClean();
    if (!held) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Scan again first",
        message: "Mint's last answer was used.",
      });
      return false;
    }
    // Rows a clean is still removing are never sent again (2026-11-23: the same 104 rows, deleted twice).
    if (alreadyGoing(entries)) {
      // Draft words for Yukun.
      await showToast({ style: Toast.Style.Success, title: "Already on its way back" });
      return false;
    }
    const verb = permanent ? "Deleting" : "Moving to the Trash";
    const token = newProgressToken();
    // Kept until its answer has been shown: an opening after this view has gone follows it (`restored`).
    const record: DiskRun = {
      token,
      key: bucket.key,
      verb,
      rows: entries.map((entry) => ({ id: entry.id, path: entry.path, bytes: entry.bytes })),
      permanent,
      startedAt: Date.now(),
      sessionID: held.sessionID,
      answerFile: runAnswerFile(token),
    };
    keepDiskRun(record);
    shownRun.current = undefined;
    // Mint claims the session as the request lands: nothing else is sent with it.
    updateSessions({ kind: "sent", source: held.source });
    return act(
      bucket,
      entries,
      verb,
      async (progressToken) =>
        sendClean(
          cli,
          record,
          freeDiskRequest({
            action: "disk.clean",
            sessionID: held.sessionID,
            itemIDs: entries.map((entry) => entry.id),
            confirmed: true,
            permanent,
            progressToken,
          }),
          {
            answered: (result, outcome) => {
              updateSessions({
                kind: "cleaned",
                source: held.source,
                next: result.nextSessionID,
                fresh: outcome.fresh,
              });
              // A chosen row is still listed, and Mint's next session does not hold it (held back by the week,
              // refused): Mint's last Scan, asked again, lists what is left with a session of its own (review 12-03
              // C-F9).
              if (outcome.fresh && savedRows) void askSavedAgain.current().catch(() => undefined);
            },
            settling: () => {
              shownRun.current = record.token;
            },
          },
        ),
      token,
      cleanExpected(record.rows.length),
    );
  };

  /**
   * ↵: everything ticked in the groups shown, one part per group (Mint takes one way of removing per request): Safe to
   * clean deleted, Yours and Keep to the Trash, Optimizable optimized. One question first when anything is deleted or
   * a Keep row goes (`planQuestion`).
   */
  const free = async (parts: Part[], question = planQuestion(parts)) => {
    // `run` and `strike.active` are this render's: a second ↵ before the next render passed them, and a double ↵ on
    // Optimizable sent two requests (review 12-03 C-F19). The latch is taken before the first wait.
    if (!parts.length || run || strike.active || !freeing.current.enter()) return;
    try {
      if (question) {
        const accepted = await confirmAlert({
          icon: Icon.Trash,
          title: question.title,
          message: question.message,
          primaryAction: {
            title: question.confirm,
            style: question.destructive ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
          },
        });
        if (!accepted) return;
      }
      for (const part of parts) {
        const bucket = buckets.find((candidate) => candidate.key === part.key);
        if (!bucket) continue;
        const done =
          part.how === "optimize"
            ? await optimizeEntries(bucket, part.entries)
            : await clean(bucket, part.entries, part.how === "clean");
        if (!done) return;
      }
    } finally {
      freeing.current.leave();
    }
  };

  const percent = (progress?: Progress) => Math.floor((progress?.fraction ?? 0) * 100);
  const looking = (key: BucketKey) => (key === "optimizable" ? copies.isLoading : scan.isLoading);
  // The listed Disk rows can be cleaned: Mint holds their session, or `disk.saved` is about to answer for the rows kept
  // from the same `last-scan.json`. Else ↵ scans again and nothing is offered to free that ↵ could not send: after a
  // Scan that stopped with nothing of Mint's in hand, or a clean that left chosen rows Mint's next session does not
  // hold (review 12-03 C-F9, C-F10).
  const diskSession = sessionFor(source, sessions, keptActs);
  const diskReady = Boolean(diskSession) || (source === "saved" && diskSession === undefined && saved.isLoading);
  // Optimizable's rows need a look again once Mint no longer holds them, or an Optimize has used them.
  const needsLook = (key: BucketKey) =>
    key === "optimizable" ? !copiesLive || copiesSpent === copiesAnswer?.sessionID : !disk || !diskReady;
  // What Mac Status kept of Mint's last Scan has no Keep list (only Free Disk asks for it): Keep waits for Mint's answer
  // (VM walk 9: 1.7 GB, then 61.7 GB two seconds later).
  const keepOnItsWay =
    (source === "saved" && saved.isLoading && savedAnswer === keptSaved && !keptSaved?.keep) ||
    (reading && !older?.disk.keep);
  const groups = buckets.map((bucket) => ({
    bucket,
    partial: bucket.key === "keep" && keepOnItsWay,
    gone: strike.gone,
    reading: bucket.key !== "optimizable" && reading,
    scanning: looking(bucket.key),
    // An older Scan read from Mint's file knows Safe to clean alone: no other group is said to be empty.
    answered:
      bucket.key === "optimizable"
        ? Boolean(copiesAnswer)
        : Boolean(disk) && !(disk === older?.disk && older?.safeOnly && bucket.key !== "safeToClean"),
    receipt: Boolean(receipts[bucket.key]),
  }));
  const sections = sectionsOf(groups, "all", ticks);
  useEffect(() => chooseFeed.current.set(sections));
  useEffect(() =>
    devHeap(
      "render",
      { paneBytes: paneBytes.current, looking: scan.isLoading || copies.isLoading, running: Boolean(run) },
      1_000,
    ),
  );
  const busy = Boolean(run) || strike.active;
  // A bucket's chosen items Mint can act on now: its look done, Optimizable's still held, none a run is removing.
  const partOf = (section: Section): Part | undefined =>
    cleanPlan(
      [section],
      (key) => looking(key) || needsLook(key),
      (entry) => Boolean(run?.ids.includes(entry.id)),
    )[0];
  // ↵ in Choose Parts…: a pushed view keeps the props it was pushed with, so it runs what this render would.
  const runSection = useRef<(section: Section) => void>(() => undefined);
  useEffect(() => {
    runSection.current = (section) => {
      const part = partOf(section);
      if (part) void free([part]);
    };
  });
  const runIDs = useMemo(() => new Set(run?.ids), [run]);
  // The Disk total, Optimizable + Safe to clean, by the rule Mac Status shows (`diskTotal`; V-T1, 12-03): Yours and
  // Keep keep their own figures. Optimizable from the Disk page's figure while no copies look of Free Disk's is listed.
  const pageFigure: PageFigure = {
    ...optimizableFigure({ bytes: page?.groups.optimizableBytes, at: page?.at }, leftThere),
    copiesAt,
  };
  // None when it cannot be said (a part not looked at, the rest 0): then no screen claims nothing is there.
  const total = freeDiskTotal(sections, pageFigure);
  const listedBytes = total.getBack;
  // A run's place, wherever the selection is: its count and its share done.
  const runDone = run ? run.ids.filter((id) => strike.struck.has(id)).length : 0;
  const runShare = run
    ? runFraction(runDone, run.ids.length, (Date.now() - run.startedAt) / 1000, run.expected)
    : undefined;
  const runBucket = run ? buckets.find((bucket) => bucket.key === run.key) : undefined;
  const runLine =
    run && runBucket
      ? {
          key: run.key,
          title: runBucket.title,
          color: runBucket.color,
          verb: run.verb,
          done: runDone,
          total: run.ids.length,
          bytes: run.bytes,
          share: runShare ?? 0,
        }
      : undefined;
  // Which look runs, in the search bar and the title (2026-11-23: an 80-second Optimizable scan said only "Scanning…").
  const lookLine =
    scan.isLoading && copies.isLoading
      ? `Scanning · ${percent(diskProgress)}% · Optimizable ${percent(copiesProgress)}%`
      : copies.isLoading
        ? `Scanning Optimizable · ${percent(copiesProgress)}%`
        : scan.isLoading
          ? `Scanning · ${percent(diskProgress)}%`
          : undefined;
  // Each bucket's look while it runs: the Disk Scan fills every bucket but Optimizable.
  const scanning: Partial<Record<BucketKey, number>> = {};
  for (const section of sections) {
    if (looking(section.key)) {
      scanning[section.key] = (section.key === "optimizable" ? copiesProgress : diskProgress)?.fraction ?? 0;
    }
  }
  const now = Date.now();
  // The Scan row, the title and the search bar's line (2026-11-23): what is listed and what Mint is doing.
  const status = freeDiskStatus({
    now,
    run: runLine,
    scanning: lookLine
      ? {
          line: lookLine,
          share: scan.isLoading ? (diskProgress?.fraction ?? 0) : (copiesProgress?.fraction ?? 0),
        }
      : undefined,
    reading: reading && !older,
    receipts: Object.values(receipts).filter((receipt): receipt is Receipt => Boolean(receipt)),
    finishedAt: Math.max(scanDoneAt.current, copiesDoneAt.current) || undefined,
    listedAt: listedTime,
    listed: Boolean(disk || copiesAnswer),
    freeable: listedBytes,
  });
  const lookOn = scan.isLoading || copies.isLoading || reading;
  const itemsFound = sections.reduce((sum, section) => sum + section.rows.length, 0);

  return (
    <List
      isShowingDetail
      isLoading={lookOn || Boolean(run) || catchingUp(saved.isLoading, listedAt, menuBar?.at)}
      navigationTitle={status.navigationTitle}
      searchBarPlaceholder={status.placeholder}
      selectedItemId={launch?.bucket}
      onSelectionChange={(id) => {
        if (id) setSelected(id);
      }}
    >
      <List.Section title="Scan" subtitle={diskLine(sections, pageFigure)}>
        {scanItem()}
      </List.Section>
      {/* By source (Yukun, 2026-12-30): a bucket's own row, then one row for each tool or place in it. */}
      {sections
        .filter((section) => SPLIT.includes(section.key))
        .map((section) => (
          <List.Section key={section.key} title={section.title} subtitle={SECTION_NOTES[section.key]}>
            {[section, ...sourceSections(section)].map((row) => bucketItem(row, section))}
          </List.Section>
        ))}
      <List.Section title="You decide">
        {sections.filter((section) => !SPLIT.includes(section.key)).map((section) => bucketItem(section))}
      </List.Section>
    </List>
  );

  /** The facts a pane ends with, drawn under its rows (2026-11-23: Raycast's Metadata pushed the rows out of view). */
  function facts(key: PaneKey, section?: Section): Fact[] {
    const careRow = careRows.find(
      (row) =>
        row.bucket === (key === "safeToClean" ? "rebuildable" : key === "optimizable" ? "optimizable" : "clutter"),
    );
    return paneFacts(key, {
      section,
      now,
      listedAt: listedTime,
      scanning: key === SCAN_ROW ? scan.isLoading || copies.isLoading : looking(key),
      itemsFound,
      autoCare: !care.data ? undefined : care.data.automationAllowed === false ? "Locked" : careRow?.on ? "On" : "Off",
      receipt: key === SCAN_ROW ? undefined : receipts[key],
    });
  }

  /**
   * The Scan row (2026-11-23): what is listed and what Mint is doing; ↵ scans every bucket again whenever nothing runs.
   * Its pane: the Scan's figure and one bar per bucket.
   */
  function scanItem() {
    const actions = paneActions(SCAN_ROW, {
      busy,
      lookOn,
      ownLook: lookOn,
      needsLook: false,
      scanTitle: status.action,
    });
    const canScan = actions[0]?.kind === "rescan";
    const summary = scanSummary({
      status,
      sections,
      now,
      listedAt: listedTime,
      scanning,
      receipts,
      run: runLine,
      page: pageFigure,
    });
    const banner = paneBanner(SCAN_ROW, { status, run: runLine, scanning });
    return (
      <List.Item
        key={SCAN_ROW}
        id={SCAN_ROW}
        icon={
          status.share !== undefined
            ? getProgressIcon(status.share, runLine ? runLine.color : Color.Green)
            : status.kind === "cleaned" || status.kind === "finished"
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : status.kind === "older"
                ? { source: Icon.Clock, tintColor: Color.Orange }
                : status.kind === "fresh"
                  ? { source: Icon.Clock, tintColor: Color.Green }
                  : status.kind === "none"
                    ? { source: Icon.MagnifyingGlass, tintColor: Color.SecondaryText }
                    : { source: Icon.Clock, tintColor: Color.SecondaryText }
        }
        // Beside the tag, the row says when (`Status.when`); with no Scan yet its title is the call and it has no tag.
        title={!runLine && canScan && status.action && status.when ? status.when : status.title}
        accessories={
          runLine
            ? [{ text: `${Math.floor(runLine.share * 100)}%` }]
            : canScan && status.action && status.kind !== "none"
              ? [{ tag: { value: status.action, color: Color.SecondaryText } }]
              : []
        }
        detail={
          <List.Item.Detail
            markdown={picturesMarkdown([scanPicture(summary, appearance, banner, facts(SCAN_ROW))], "Last Scan")}
          />
        }
        actions={panel(SCAN_ROW, actions)}
      />
    );
  }

  /**
   * A bucket on the left, or one source of it (`bucket`: the one it is part of): its size and how many are chosen; its
   * pane on the right, what it can give back over every row of it.
   */
  function bucketItem(section: Section, bucket = section) {
    const key = section.key;
    const id = rowID(section);
    const receipt = section.source ? undefined : receipts[key];
    // A run on one source is not another's.
    const runsHere =
      !section.source || section.rows.some((row) => row.entry.ids.some((rowOfRun) => runIDs.has(rowOfRun)));
    const ownRun = runLine?.key === key && runsHere ? runLine : undefined;
    const left = sourceRow(
      section,
      leftRow(section, {
        scanning: scanning[key],
        running: ownRun,
        receipt,
        counted: key === "optimizable" ? total.optimizable : undefined,
      }),
    );
    const part = section.state === "rows" ? partOf(section) : undefined;
    const ownConversations = section.source?.key === "agent:codex" ? conversations : undefined;
    const actions = rowActions(
      paneActions(key, {
        section,
        part,
        busy,
        lookOn,
        ownLook: looking(key),
        needsLook: needsLook(key),
      }),
      {
        section,
        part,
        parts: section.source ? partsOfSource(section).length + sameOwner(sections, section).length : 0,
        conversations: ownConversations,
      },
    );
    const banner = paneBanner(key, {
      status,
      run: ownRun,
      scanning,
      hasRows: section.state === "rows",
      receipt,
    });
    // What the row can give back, drawn over its files (Yukun, 2026-12-30); Yours and Keep open on their files.
    const drawn =
      section.state === "rows" && SPLIT.includes(key)
        ? figureMarkdown(figures.current, id, {
            section,
            bucket,
            appearance,
            now: key === "optimizable" ? nowBytes(figureRows(section), sizes.data?.now) : undefined,
            conversations: ownConversations,
            banner,
          })
        : undefined;
    let markdown: string;
    if (section.state === "rows") {
      // The pane opens on the items (2026-11-23): one line with the bucket's name, size and chosen count (and the
      // banner while a look or a run is under way) over its first rows, in the same image. The selected bucket's rows
      // up to `ROWS_DRAWN_MOST`, then a line for the rest; the others draw their first page, so switching shows rows at
      // once. What the bucket is, its kinds and its facts come after the last row. A render that changes nothing the
      // pane shows gets the same markdown back (round 15, VM walk 6 F1).
      const selectedHere = selected === id;
      const files = rowsMarkdown(
        section,
        marksOf(section, strike.struck),
        appearance,
        pageCache.current,
        {
          icons: rowIcons,
          head: paneHead(section, drawn ? undefined : banner),
          pages: selectedHere ? undefined : drawn ? 0 : 1,
          after: selectedHere
            ? picturesMarkdown([footerPicture(section, facts(key, section), appearance)], section.title)
            : undefined,
        },
        section.title,
      );
      markdown = [drawn, files].filter(Boolean).join("\n\n");
      if (selectedHere) paneBytes.current = markdown.length;
    } else {
      // Where more can go, after a run took every row of this one: a part of the Disk total, else Yours (F29, 12-03).
      const more = moreToGo(sections, key);
      const bucket = buckets.find((candidate) => candidate.key === key);
      const message = bucketMessage(section, {
        busy,
        scanning: scanning[key],
        receipt,
        how: key === "optimizable" ? "optimize" : receipt?.text === "moved to the Trash" ? "trash" : "clean",
        more,
        gone: bucket?.entries.length,
        // Optimizable's figure from the Disk page, while Mint has not looked at copies since (`pageOptimizable`).
        pageBytes:
          key === "optimizable" && !pageFigure.left
            ? pageOptimizable(pageFigure.bytes, pageFigure.at, copiesAt)
            : undefined,
      });
      markdown = picturesMarkdown(
        [messagePicture(message, section.color, appearance, banner, facts(key, section))],
        section.title,
      );
    }
    return (
      <List.Item
        key={id}
        id={id}
        icon={
          left.icon.kind === "ring"
            ? getProgressIcon(left.icon.share, section.color)
            : left.icon.kind === "check"
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : left.icon.kind === "clock"
                ? { source: Icon.Clock, tintColor: Color.SecondaryText }
                : { source: Icon.CircleFilled, tintColor: section.color }
        }
        title={left.title}
        accessories={[
          { text: left.size },
          ...(left.tag
            ? [
                {
                  tag: {
                    value: left.tag.text,
                    color:
                      left.tag.tone === "bucket"
                        ? section.color
                        : left.tag.tone === "done"
                          ? Color.Green
                          : Color.SecondaryText,
                  },
                },
              ]
            : []),
        ]}
        detail={<List.Item.Detail markdown={markdown} />}
        actions={panel(key, actions, section, part)}
      />
    );
  }

  /**
   * A row's panel, in `paneActions`' order. An action keeps its own key from the third place on (`ownKey`): Choose
   * Items… ⌘T, Choose All ⌘⇧T, Scan Again ⌘R, Auto Care… ⌘⇧A.
   */
  function panel(key: PaneKey, actions: PaneAction[], section?: Section, part?: Part) {
    const entries = section?.rows.map((row) => row.entry) ?? [];
    const allTicked = Boolean(section) && allTickedOf(key === SCAN_ROW ? "keep" : key, section?.rows ?? []);
    return (
      <ActionPanel>
        {actions.map((action, index) => {
          switch (action.kind) {
            case "free":
              return part ? (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={part.how === "optimize" ? Icon.Stars : Icon.Trash}
                  style={part.how === "optimize" ? Action.Style.Regular : Action.Style.Destructive}
                  onAction={() => free([part])}
                />
              ) : null;
            case "parts":
              return section ? (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={Icon.CheckList}
                  onAction={() =>
                    push(
                      <ChooseParts
                        section={section}
                        feed={chooseFeed.current}
                        sizes={sizes.data?.now}
                        conversations={section.source?.key === "agent:codex" ? conversations : undefined}
                        onChange={setTicks}
                        onRun={(chosen) => runSection.current(chosen)}
                      />,
                    )
                  }
                />
              ) : null;
            case "conversations":
              return (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={Icon.SpeechBubble}
                  onAction={() => openConversations()}
                />
              );
            case "deletePermanently": {
              if (!part) return null;
              const deletes: Part = { ...part, how: "clean" };
              return (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={ownKey(index, Keyboard.Shortcut.Common.RemoveAll)}
                  onAction={() => free([deletes], planQuestion([deletes]))}
                />
              );
            }
            case "choose":
            case "showItems":
              return section ? (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={action.kind === "choose" ? Icon.CheckList : Icon.List}
                  shortcut={ownKey(index, TICK_KEY)}
                  onAction={() =>
                    push(
                      <ChooseItems
                        section={section}
                        feed={chooseFeed.current}
                        onChange={setTicks}
                        readOnly={action.kind === "showItems"}
                      />,
                    )
                  }
                />
              ) : null;
            case "tickAll":
              return (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={allTicked ? Icon.Circle : Icon.CheckCircle}
                  shortcut={ownKey(index, TICK_ALL_KEY)}
                  onAction={() =>
                    setTicks((current) => tickAll(key === SCAN_ROW ? "keep" : key, entries, !allTicked, current))
                  }
                />
              );
            case "scanGroup":
              return key === SCAN_ROW ? null : (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={Icon.ArrowClockwise}
                  onAction={() => scanGroup(key)}
                />
              );
            case "rescan":
              return (
                <Action
                  key={action.kind}
                  title={action.title}
                  icon={Icon.ArrowClockwise}
                  shortcut={ownKey(index, Keyboard.Shortcut.Common.Refresh)}
                  onAction={rescan}
                />
              );
            case "autoCare":
              return (
                <AutoCareAction
                  key={action.kind}
                  before={index}
                  context={{
                    section: "disk",
                    ...(key === SCAN_ROW || key === "keep"
                      ? {}
                      : {
                          bucket:
                            key === "safeToClean"
                              ? "rebuildable"
                              : key === "yours" || key === "look"
                                ? "clutter"
                                : "optimizable",
                        }),
                  }}
                />
              );
            case "openMint":
              return (
                <Action key={action.kind} title={action.title} icon={Icon.AppWindow} onAction={() => openMint()} />
              );
          }
        })}
      </ActionPanel>
    );
  }
}

/**
 * Choose Items… (⌘T): a bucket's every item, ↵ ticking or unticking one, ⌘⇧T all of them. It lists what Free Disk
 * lists now (`feed`), not what it listed when pushed, so a Scan that lands meanwhile shows here at once; each tick is
 * applied to Free Disk's current ticks (`onChange`), so Esc returns to Free Disk with the ticks kept and ↵ there cleans
 * what is chosen. Keep's items are listed read-only ("Show Items…") from a Mint before 1.2.8; from Mint 1.2.8 a row
 * Mint says can go is chosen here as in Yours, and every other row keeps its lock and says why, as the Disk page's.
 */
function ChooseItems({
  section: pushed,
  feed,
  onChange,
  readOnly = false,
}: {
  section: Section;
  feed: Feed<Section[]>;
  onChange: (update: (current: Ticks) => Ticks) => void;
  readOnly?: boolean;
}) {
  const { pop } = useNavigation();
  const section = chooseSection(useSyncExternalStore(feed.subscribe, feed.get), pushed);
  const rows = section.rows;
  const entries = rows.map((row) => row.entry);
  const allTicked = allTickedOf(section.key, rows);
  const allTitle = allTicked ? "Leave Out All" : "Choose All";
  // A row that cannot be ticked: every row of a read-only list, and in Keep each row Mint says stays (its lock).
  const locked = (entry: Entry) => readOnly || !canTick(section.key, entry);
  const bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  return (
    <List navigationTitle={`Free Disk › ${section.title}`} searchBarPlaceholder={`Search ${section.title}…`}>
      <List.Section
        title={section.title}
        subtitle={readOnly ? `${plural(rows.length, "item")} · ${formatCompact(bytes)}` : chooseLine({ rows })}
      >
        {rows.map(({ entry, ticked }) => {
          const toggleTitle = ticked ? "Leave Out" : "Choose";
          // A Keep row that stays says why, as the Disk page's row does (Mint 1.2.8).
          const why = section.key === "keep" && locked(entry) ? entry.item?.blockedReason?.trim() : undefined;
          return (
            <List.Item
              key={entry.id}
              id={entry.id}
              icon={
                locked(entry)
                  ? { source: Icon.Lock, tintColor: section.color }
                  : {
                      source: ticked ? Icon.CheckCircle : Icon.Circle,
                      tintColor: ticked ? section.color : Color.SecondaryText,
                    }
              }
              title={entry.title}
              subtitle={whyAndWhere(why, entry.path)}
              keywords={[entry.path, chipOf(section.key, entry)]}
              accessories={[
                { tag: { value: chipOf(section.key, entry), color: section.color } },
                { text: formatCompact(entry.bytes) },
              ]}
              actions={
                locked(entry) ? (
                  <ActionPanel>
                    <Action.ShowInFinder path={entry.path} />
                    <Action.CopyToClipboard title="Copy Path" content={entry.path} />
                    <Action title="Back to Free Disk" icon={Icon.ArrowLeft} onAction={pop} />
                  </ActionPanel>
                ) : (
                  <ActionPanel>
                    <Action
                      title={toggleTitle}
                      icon={ticked ? Icon.Circle : Icon.CheckCircle}
                      onAction={() => onChange((current) => toggleTick(section.key, entry, current))}
                    />
                    <Action.ShowInFinder path={entry.path} />
                    <Action
                      title={allTitle}
                      icon={allTicked ? Icon.Circle : Icon.CheckCircle}
                      shortcut={TICK_ALL_KEY}
                      onAction={() => onChange((current) => tickAll(section.key, entries, !allTicked, current))}
                    />
                    <Action title="Back to Free Disk" icon={Icon.ArrowLeft} onAction={pop} />
                  </ActionPanel>
                )
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
