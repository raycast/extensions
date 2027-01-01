import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, LaunchType, List, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import "./command-name";
import { appearanceNow } from "./appearance";
import { AskingMintRow } from "./asking-mint";
import {
  CareWrite,
  DiskCareToggle,
  FolderCareActions,
  LockedCareAction,
  MemoryCareActions,
  careTag,
  useCareWrite,
} from "./care-actions";
import { readStatus } from "./mint-ai";
import { AutoCareLaunch, DiskRow, diskRows, folderText, freshCare, launchSelection } from "./mint-care";
import {
  COLD_READ_MS,
  MintCLIVersion,
  escapeMarkdown,
  formatCompact,
  openMint,
  plural,
  processRuns,
  ranOutOfTime,
  runMintSurface,
} from "./mint-cli";
import {
  AutoCareJSON,
  COULD_NOT_FINISH,
  MemoryJSON,
  PILE_COLORS,
  STATUS_WORDS,
  TIER_COLORS,
  filesToSort,
  folderStatus,
  readPhase,
  statusFolders,
  statusPlaceholder,
  waitingText,
} from "./mint-model";
import { allowanceLine } from "./mint-parity";
import type { AccessAnswer } from "./mint-parity";
import { NEW_WORDS } from "./mint-plan";
import {
  diskTotal,
  lastCopiesLook,
  lastMintScan,
  lastScanStamp,
  mintSetupFinished,
  paneParts,
  savedFolderProgress,
  savedGroupsAt,
  savedPlaces,
  statusSearchLine,
} from "./mint-saved";
import type { SavedPlace } from "./mint-saved";
import { PANE_WIDTH, listSVG, markdownImage } from "./mint-visuals";
import { bucketsOf, chipsOf } from "./mint-panes";
import type { DiskScan } from "./mint-panes";
import { MissingMint } from "./missing-mint";
import { PlanWall } from "./plan-wall";
import { readListedBefore, readOlderScan, savedPastItsDay } from "./older-scan";
import type { OlderScan } from "./older-scan";
import { lastScanAt, mintScannedSince, optimizableFigure, scanTimeOf, scannedAgo } from "./recent-answer";
import {
  FREE_DISK_ANSWER,
  keepSaved,
  lastRunEnded,
  optimizableLeft,
  organizedFolders,
  raycastScanAt,
  readDiskRun,
  readKeptSaved,
  readLastSaved,
  readRecent,
  readText,
} from "./recent-store";
import { sayReadFailed } from "./read-failed";
import { runPhase } from "./disk-run";
import type { DiskClean, DiskRun, RunPhase } from "./disk-run";
import {
  copiesLookKey,
  freeDiskFigures,
  keptCopies,
  keptOnOpen,
  keptOptimizable,
  keptOptimizableParts,
  keptUse,
  statusSafeToClean,
  statusSavedLook,
} from "./free-disk-list";
import type { CopiesLook, FigurePart, FreeDiskAnswer } from "./free-disk-list";
import { useMintChanges } from "./use-mint-changes";
import { useMintCLI } from "./use-mint-cli";

/** Safe to clean's figure, its parts, and when it was found. */
type SafeLook = { at: number; safeToCleanBytes: number; parts: FigurePart[] };

/** Mint's last Scan as `disk.saved` lists it, with the `last-scan.json` it came from. */
type SavedRows = {
  available: boolean;
  savedAt?: string;
  sessionID?: string;
  sections?: DiskScan["sections"];
  stamp?: string;
};

// Mac Status as a list (2026-11-12, Yukun approved the redesign in output/raycast-redesign-2026-11-12/): one row
// per thing that can come back (Optimizable, Safe to clean, idle apps, each managed folder), each with its Auto
// Care state. ↵ opens that thing's command, ⌘⇧A turns its Auto Care on or off, and nothing is cleaned here. It
// takes the Auto Care command's place (`AutoCareAction` opens this page at the row). The detail pane: the figure,
// one bar, then facts as Metadata labels. "Auto Care, last 7 days" is left out until Yukun chooses its measure
// (131.2 GB on her Mac counts caches cleaned again and again).

type Preview = { result?: { filesMoved?: number; alreadyInPlaceCount?: number } };
/** A folder's dry run: what it would sort, or the words for a preview that ended without an answer. */
type PreviewAnswer = { result?: Preview["result"]; failed?: string };

/** What each row says in one line under its figure. Draft words, for Yukun's approval. */
const SENTENCES = {
  optimizable: "Space back without deleting a single file.",
  rebuildable: "Space back from caches your apps rebuild on their own.",
  idle: "Memory back from apps you're not using.",
  folder: "A tidy folder in one step.",
  setup: "Set up once in Mint, and your folders and Auto Care look after themselves. Setup is free.",
};

export default function Command(props: LaunchProps<{ launchContext?: AutoCareLaunch }>) {
  const { resolution, recheck } = useMintCLI();
  // Mint scanned or cleaned while this is open (in the app, its hourly look, Auto Care, a clean Free Disk left
  // running): the page is read again as a new opening reads it, on the row the person is on. Kept answers are drawn at
  // once, and Safe to clean's figure stays until Mint answers, so nothing goes blank.
  const row = useRef<string | undefined>(undefined);
  const drawn = useRef<SafeLook | undefined>(undefined);
  const [reading, setReading] = useState<{ count: number; row?: string }>({ count: 0 });
  useMintChanges(false, () => setReading(({ count }) => ({ count: count + 1, row: row.current })));
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return (
    <MacStatus
      key={reading.count}
      cli={resolution.path}
      version={resolution.version}
      launch={props.launchContext}
      row={reading.row}
      onRow={(id) => {
        row.current = id;
      }}
      drawn={drawn}
    />
  );
}

function MacStatus({
  cli,
  version,
  launch,
  row: at,
  onRow,
  drawn,
}: {
  cli: string;
  version: MintCLIVersion;
  launch?: AutoCareLaunch;
  /** The row to open on when the page is read again. */
  row?: string;
  onRow?: (id: string | undefined) => void;
  /** Safe to clean as last drawn while this command is open. */
  drawn?: { current: SafeLook | undefined };
}) {
  // Every answer is kept and drawn at once on the next opening, then read again behind it. Each read is a mint-cli of
  // its own that checks Mint.app's signature first, up to 48 s on a slow Mac (`COLD_READ_MS`). The Files rows come
  // from autocare.list, whose folders are organize.folders' (both `config.managedFolders`): one cold read fewer, and
  // the rows and their Auto Care land together (VM walk 12-03 V-F1).
  //
  // A read that fails says so in Mac Status's own words, as History's do (round 12), not in Raycast's "Failed to fetch
  // latest data" (VM walk 6 F4: twice on a cold Mint): one toast for the opening, the first read that fails; Retry,
  // the person's, asks every read again. Its rows say the rest ("—", "Try Again").
  const told = useRef(false);
  const failed = (couldNot: string) => (failure: Error) => {
    if (told.current) return;
    told.current = true;
    void sayReadFailed(failure, couldNot, () => {
      told.current = false;
      refresh();
    });
  };
  const status = useCachedPromise(async (path: string) => readStatus(path), [cli], {
    onError: failed(COULD_NOT_FINISH),
  });
  const care = useCachedPromise(
    async (path: string) => runMintSurface<AutoCareJSON>(path, { action: "autocare.list" }, COLD_READ_MS),
    [cli],
    { onError: failed(STATUS_WORDS.folders) },
  );
  const memory = useCachedPromise(
    async (path: string) => runMintSurface<MemoryJSON>(path, { action: "memory.scan" }, COLD_READ_MS),
    [cli],
    { onError: failed(STATUS_WORDS.memory) },
  );
  const access = usePromise(
    async (path: string) => runMintSurface<AccessAnswer>(path, { action: "access.check" }, COLD_READ_MS),
    [cli],
    { onError: failed(COULD_NOT_FINISH) },
  );
  // A read that ended without an answer says so on its rows, with what to do next; "…" is only for a read under way.
  const careRead = readPhase(care);
  const folderList = statusFolders(care.data);
  const filesFailed = statusPlaceholder("folders", care, ranOutOfTime(care.error));
  const memoryFailed = statusPlaceholder("memory", memory, ranOutOfTime(memory.error));
  // How many loose files each folder would sort: the dropdown's last count when Mint has one, else (up to three
  // folders) the dropdown's own dry run. Each preview walks its folder and ends with this view.
  const [savedCounts] = useState(() => savedFolderProgress(organizedFolders()));
  const previewed = (folderList ?? [])
    .filter((folder) => savedCounts[folder.path] === undefined)
    .slice(0, 3)
    .map((folder) => folder.path);
  const previewEnd = useRef<AbortController>(undefined);
  const previews = usePromise(
    async (path: string, paths: string[]) => {
      const answers = await Promise.all(
        paths.map((target) =>
          runMintSurface<Preview>(
            path,
            { action: "organize.preview", path: target },
            120_000,
            previewEnd.current?.signal,
          ).then(
            (preview): PreviewAnswer => ({ result: preview.result }),
            (error: unknown): PreviewAnswer => ({
              failed: ranOutOfTime(error)
                ? STATUS_WORDS.busy
                : (error instanceof Error && error.message) || STATUS_WORDS.busy,
            }),
          ),
        ),
      );
      return Object.fromEntries(paths.map((target, index) => [target, answers[index]]));
    },
    [cli, previewed],
    { execute: previewed.length > 0, abortable: previewEnd },
  );
  const { write, busy } = useCareWrite(cli, () => care.revalidate());
  // The row another command asked for, until the person moves.
  const [asked, setAsked] = useState<string | undefined>(() => at ?? launchSelection(launch));

  const appearance = appearanceNow();
  // Read once per opening: the Disk page's groups and places, and the menu bar's figure from Mint's last Scan. A
  // `useState` first value is read once; `useRef(read())` read the files again at every render (round 11).
  const [saved] = useState(() => savedGroupsAt());
  const [savedWhere] = useState(() => savedPlaces());
  const [menuBar] = useState(() => lastMintScan());
  // Read when Mac Status opens: someone who finishes the first run in Mint comes back to a new opening.
  const [setupDone] = useState(() => mintSetupFinished());
  const groups = status.data?.groups ?? saved?.groups;
  // When the Disk page's figures were sorted. Auto Care may have cleaned since.
  const pageAt = parsedTime(status.data?.groups?.scannedAt ?? savedWhere?.scannedAt) ?? saved?.at;
  // Free Disk's clean, running now or ended since these figures (2026-11-23: Mac Status read Safe to clean 28.1 GB
  // from the Disk page of 11-20 while a 28.3 GB delete ran, and the same after it had freed 9 GB).
  const [diskRun] = useState(() => {
    const run = readDiskRun();
    return run ? { run, phase: runPhase(run, Date.now(), readText, processRuns) } : undefined;
  });
  // Free Disk's own last Scan in Raycast: its groups, as Free Disk draws them, so the two commands never show two
  // figures for one group; which of it and Mint's last Scan counts is Free Disk's own rule (`statusSavedLook`). Within
  // its hour, less what a clean took out of it (VM walk 3 12-03 W3-DA). Optimizable is the copies Free Disk lists, its
  // kept answer's or a look kept alone (round 9). Read once per opening, as Free Disk reads them on open.
  const [freeDiskLook] = useState(() => newerFreeDiskLook(version, diskRun));
  const freeDisk = freeDiskLook.figures;
  const running = diskRun?.phase.phase === "running" ? diskRun.run : undefined;
  const [runEnded] = useState(() => (diskRun && diskRun.phase.phase !== "running" ? Date.now() : lastRunEnded()));
  const figuresFrom = freeDisk?.at ?? pageAt;
  const savedRows = version.capabilities?.includes("surface.saved.v1") ?? false;
  // Mint's last Scan as the clean left it, read when the figures in hand are from before the clean.
  const afterRun = !running && runEnded !== undefined && (figuresFrom === undefined || runEnded > figuresFrom);
  /** Safe to clean's figure in Mint's last Scan, as Free Disk groups it, its parts, and when that Scan ran. */
  const lookOf = (answer: SavedRows | undefined) => {
    if (!answer?.available || !answer.sections || !answer.savedAt) return undefined;
    const listed = bucketsOf(
      { sessionID: answer.sessionID ?? "", sections: answer.sections },
      undefined,
      version.capabilities?.includes("surface.groups.v1") ?? false,
    ).find((bucket) => bucket.key === "safeToClean");
    return {
      at: scanTimeOf(Date.parse(answer.savedAt), menuBar?.at),
      safeToCleanBytes: listed?.bytes ?? 0,
      parts: listed
        ? chipsOf(listed.key, listed.entries).map((chip) => ({ title: chip.title, bytes: chip.bytes }))
        : [],
    };
  };
  // What Free Disk last listed from Mint's last Scan, while last-scan.json is still that file (2026-11-23 08:32: Mac
  // Status said 28.1 GB, the Disk page's figure from 11-20, while Mint's last Scan held 45 rows, 26.3 GB).
  const [keptLook] = useState(() => lookOf(readKeptSaved<SavedRows>(lastScanStamp())));
  // Free Disk acts on its kept answer while Mint holds its session, and asks for nothing else meanwhile (`keptUse`).
  const freeDiskActs =
    keptUse({ now: Date.now(), at: freeDisk?.at, session: freeDisk?.session, saved: "asking" }) === "act";
  // Mint's last Scan, as Free Disk lists it: asked once a clean has ended since the figures in hand, and when none of it
  // is kept for this last-scan.json (Free Disk not opened since Mint wrote it), unless Free Disk acts on its own kept
  // answer. Before, Mac Status took the Disk page's grouping instead (round 11, VM walk 5 F1: 49.7 GB, Free Disk 17.4).
  // Beside another command's kept answer too (Get Back Space's Scan): Free Disk lists Mint's last Scan of the same look
  // in its place (round 14), and Mac Status counts what Free Disk lists.
  const askSaved = savedRows && (afterRun || Boolean(freeDisk?.otherScan) || (!keptLook && !freeDiskActs));
  const freshEnd = useRef<AbortController>(undefined);
  const fresh = usePromise(
    async (path: string) => {
      const stamp = lastScanStamp();
      const answer = await runMintSurface<SavedRows>(path, { action: "disk.saved" }, 60_000, freshEnd.current?.signal);
      return { ...answer, stamp };
    },
    [cli],
    {
      execute: askSaved,
      abortable: freshEnd,
      // Free Disk lists it at once next time.
      onData: (answer) => keepSaved(answer.stamp, answer),
      onError: failed(COULD_NOT_FINISH),
    },
  );
  // Safe to clean's read did not answer (VM walk 6 F4, W8: "4.9 GB can come back" with Safe to clean "—", Free Disk
  // 22.7 GB): the last answer kept for it stands in, unless a clean ended since its Scan; else the total is not known.
  const freshFailed = askSaved && Boolean(fresh.error) && !fresh.data;
  const [lastLook] = useState(() => lookOf(readLastSaved<SavedRows>()));
  const lastStands =
    freshFailed && lastLook && (runEnded === undefined || lastLook.at > runEnded) ? lastLook : undefined;
  // Mint's last Scan or Free Disk's kept answer, by the rule Free Disk lists by, so the two show one figure (Codex
  // review 12-03 R4-3: the older of the two was taken).
  const freshLook = statusSavedLook({
    now: Date.now(),
    kept: freeDisk,
    asked: lookOf(fresh.data),
    cached: keptLook ?? lastStands,
  });
  // Nothing newer to count: the last Scan there was, as Free Disk shows it (`older-scan.ts`).
  const [pastItsDay] = useState(() => savedPastItsDay());
  const asking = askSaved && !fresh.data && !fresh.error && !pastItsDay;
  const showOlder = savedRows && !freshLook && !freeDisk && !diskRun && !asking;
  const older = useMemo(() => (showOlder ? readOlderScan(freeDiskKey(version)) : undefined), [showOlder, version]);
  const lookOfOlder = (scan: OlderScan | undefined) =>
    scan && {
      ...lookOf({ available: true, sections: scan.disk.sections, savedAt: new Date(scan.at).toISOString() })!,
      at: scan.at,
    };
  const olderLook = lookOfOlder(older);
  // Read again while open (a new Scan in Mint, a clean): the figure already on screen stays, with its own time, until
  // Mint answers (VM walk 9 12-22: Mint took 30 s after a Mac's first whole Scan). Opened after that Scan, the figure
  // Free Disk or Mac Status showed before it. Not a figure from before a clean, nor while one runs.
  const [before] = useState(
    () => drawn?.current ?? (askSaved ? lookOfOlder(readListedBefore(freeDiskKey(version))) : undefined),
  );
  const cleaned = Boolean(running) || (runEnded !== undefined && runEnded > (before?.at ?? 0));
  const holds = asking && !freshLook && !freeDiskActs && !cleaned;
  const heldLook = holds ? before : undefined;
  const shownLook = freshLook ?? olderLook ?? heldLook;
  // When Mint last looked at copies: the Disk page's Optimizable figure counts only while it is newer.
  const [copiesAt] = useState(() => lastCopiesLook());
  const [leftThere] = useState(() => optimizableLeft());
  const counted = optimizableFigure({ bytes: groups?.optimizableBytes, at: pageAt ?? saved?.at }, leftThere);
  // Safe to clean is the figure Free Disk lists (round 11, VM walk 5 F1): Mint's last Scan or Free Disk's kept answer;
  // while Mint's last Scan is on its way, none; the Disk page's figure only on a Mint without `disk.saved`.
  const safe = statusSafeToClean({
    savedRows,
    look: shownLook,
    kept: freeDisk,
    keptActs: freeDiskActs,
    asking,
    page: groups?.safeToCleanBytes,
  });
  const safeToClean = safe.bytes;
  // The Disk total Free Disk shows too, Optimizable + Safe to clean (`diskTotal`; Yukun 2026-12-03, V-T1). Optimizable:
  // the copies Free Disk lists (`keptCopies`), else the Disk page's figure while Mint has not looked at copies since,
  // else not known ("—"), counting nothing; Safe to clean still counts.
  const { getBack, optimizable, optimizableUnknown, safeToCleanUnknown, known, totalUnknown } = diskTotal({
    looked: freeDiskLook.optimizable,
    page: counted.bytes,
    pageAt: counted.at,
    copiesAt,
    safeToClean,
    waiting: safe.from === "asking",
    failed: freshFailed && !shownLook,
  });
  // When the figures shown were found, and by whom ("Figures from").
  const groupsAt = safe.from === "saved" ? shownLook?.at : safe.from === "kept" ? freeDisk?.at : pageAt;
  // The menu bar's time is the Scan's own; the history's is when Mint last rewrote its queue (a clean rewrites it too),
  // so it stands in only when there is no snapshot.
  // One "Last Scan" with Free Disk's (`lastScanAt`, round 15): the newest Scan Mint or Raycast ran.
  const newestScan = heldLook
    ? heldLook.at
    : lastScanAt({
        shown: groupsAt,
        mint: menuBar?.at ?? parsedTime(status.data?.disk?.scanDate),
        raycast: raycastScanAt(),
      });
  if (drawn && safe.bytes !== undefined && groupsAt !== undefined)
    drawn.current = { at: groupsAt, safeToCleanBytes: safe.bytes, parts: safe.parts };
  const figuresBehind = groupsAt !== undefined && newestScan !== undefined && newestScan - groupsAt > 60 * 60_000;
  const places = savedWhere?.places ?? [];
  // What each Disk pane lists under its figure: the parts of that figure, from the rows or the page it came from, adding
  // up to it (`paneParts`; VM walk 5 O2: Safe to clean's 17.6 GB over the page's places, 49.7 GB; Optimizable's 4.5 GB
  // from a look over the page's 4.04 GB).
  const placeParts = (pick: (place: SavedPlace) => number): FigurePart[] =>
    places.map((place) => ({ title: place.title, bytes: pick(place) }));
  const optimizableParts =
    freeDiskLook.optimizable !== undefined
      ? freeDiskLook.optimizableParts
      : optimizable !== undefined
        ? placeParts((place) => place.optimizable)
        : [];
  const safeToCleanParts = safe.from === "page" ? placeParts((place) => place.safeToClean) : safe.parts;
  const rows = diskRows(care.data);
  const locked = care.data?.automationAllowed === false;
  const lockedCare = locked ? <LockedCareAction cli={cli} version={version} /> : null;
  const idle = memory.data?.piles?.idleBytes;
  const toSortOf = (path: string) => previews.data?.[path]?.result?.filesMoved ?? savedCounts[path];
  // The Files section's count: "…" until every folder's is in, never 0 for one not yet counted (round 15).
  const toSortLine = filesToSort(
    (folderList ?? []).map((folder) => ({
      toSort: toSortOf(folder.path),
      failed: Boolean(previews.data?.[folder.path]?.failed),
    })),
  );
  const allowance = allowanceLine(access.data);

  const onFor = rows.filter((row) => row.on && row.bucket !== "clutter").map((row) => row.title);
  // Mint answered and no part of the Disk total is known (its Disk page has not drawn on this Mac): the menu bar's
  // figure, never a wait. With a part known and no total (a part not looked at, the rest 0), Auto Care's state alone.
  // While Safe to clean's figure is on its way, it waits ("…") and no total is shown: "Asking Mint…".
  const noGroups = !known && safe.from !== "asking" && Boolean(status.data || status.error);
  const placeholder = statusSearchLine({
    getBack,
    known,
    answered: Boolean(status.data || status.error),
    menuBar,
    onFor,
    waiting: safe.from === "asking",
  });

  const open = (name: string, title: string, context?: Record<string, unknown>) => async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context });
    } catch (error) {
      // Raycast refuses when that command is turned off in its settings.
      await showFailureToast(error, { title: `Could not open ${title}` });
    }
  };
  const refresh = () => {
    status.revalidate();
    care.revalidate();
    memory.revalidate();
    access.revalidate();
    previews.revalidate();
    if (askSaved) fresh.revalidate();
  };
  const tail = (
    <ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      {access.data?.plan === false ? (
        <Action.Push
          title={NEW_WORDS.goUnlimitedAction}
          icon={Icon.Stars}
          target={<PlanWall cli={cli} version={version} />}
        />
      ) : null}
    </ActionPanel.Section>
  );
  // The Disk Scan's age and the week's allowance belong to the Disk rows; Memory and Files rows leave them out.
  const facts = (labels: Array<{ title: string; text: string }>, tag: { value: string; on: boolean }, disk = false) => (
    <List.Item.Detail.Metadata>
      {labels.map((label) => (
        <List.Item.Detail.Metadata.Label key={label.title} title={label.title} text={label.text} />
      ))}
      <List.Item.Detail.Metadata.Separator />
      <List.Item.Detail.Metadata.TagList title="Auto Care">
        <List.Item.Detail.Metadata.TagList.Item text={tag.value} color={tag.on ? Color.Green : Color.SecondaryText} />
      </List.Item.Detail.Metadata.TagList>
      {/* Every row's Auto Care turns on and off here, as in the app; the key is said where the state is, since the
          bar shows only ↵ (Yukun, 2026-11-22: "app 如果是可以 turn on turn off，你这儿就也可以"). ⌘⇧A needs Mint's
          answer: with none, the line says what to do next instead (VM walk 12-03 V-F1). */}
      {careRead === "answered" ? (
        <List.Item.Detail.Metadata.Label title={tag.on ? "Turn it off" : "Turn it on"} text="⌘⇧A" />
      ) : careRead === "failed" ? (
        <List.Item.Detail.Metadata.Label title={STATUS_WORDS.tryAgain} text="⌘R" />
      ) : null}

      {disk && newestScan ? <List.Item.Detail.Metadata.Label title="Last Scan" text={scannedAgo(newestScan)} /> : null}
      {disk && figuresBehind && groupsAt ? (
        <List.Item.Detail.Metadata.Label
          title="Figures from"
          text={`${safe.from === "saved" ? "Mint's last Scan" : safe.from === "kept" ? "Free Disk" : "Mint's Disk page"}, ${scannedAgo(groupsAt)}`}
        />
      ) : null}
      {allowance ? <List.Item.Detail.Metadata.Label title="This week" text={allowance} /> : null}
    </List.Item.Detail.Metadata>
  );
  const picture = (value: string, label: string, color: string, lit: number, rest: number[]) => {
    const drawn = listSVG({
      appearance,
      value,
      label,
      color,
      rows: [],
      whole: [{ bytes: lit, lit: true }, ...rest.map((bytes) => ({ bytes, lit: false }))],
    });
    return markdownImage(drawn.svg, PANE_WIDTH, drawn.height, value);
  };

  const diskItem = (row: DiskRow, bytes: number | undefined, other: number | undefined) => {
    const key = row.bucket === "optimizable" ? "optimizable" : "safeToClean";
    const color = row.bucket === "optimizable" ? TIER_COLORS.optimizable : TIER_COLORS.safeToClean;
    // The parts of the figure, adding up to it (`paneParts`).
    const where = paneParts(bytes, key === "optimizable" ? optimizableParts : safeToCleanParts);
    // Until Mint answers, the tag waits ("…") rather than reading Off and flipping to Auto; "—" once it did not answer.
    // "On", not "Auto": beside a figure like "639 MB" the longer tag was cut off in the list (Raycast, 2026-11-20).
    const tag = locked ? "Locked" : !care.data ? waitingText(careRead) : row.on ? "On" : "Off";
    // Free Disk's clean in this group, while it runs: what is on its way back, never the figure from before it.
    const here = running && running.key === key ? running : undefined;
    const runBytes = here ? here.rows.reduce((sum, item) => sum + item.bytes, 0) : 0;
    // Not known here ("—", never "…"): Optimizable's page figure is older than Mint's last look at copies (Free Disk
    // finds it), or Safe to clean has no Scan's figure while Optimizable has one.
    const unknown = key === "optimizable" ? optimizableUnknown : safeToCleanUnknown;
    return (
      <List.Item
        key={row.bucket}
        id={`disk:${row.bucket}`}
        icon={{ source: Icon.CircleFilled, tintColor: color }}
        title={row.title}
        accessories={[
          {
            text: here
              ? `${here.verb}…`
              : bytes === undefined
                ? noGroups || unknown
                  ? "—"
                  : "…"
                : formatCompact(bytes),
          },
          careTag(tag, row.on),
        ]}
        detail={
          <List.Item.Detail
            markdown={
              here
                ? // Draft words for Yukun.
                  picture(formatCompact(runBytes), "On its way back now. Free Disk shows each item go.", color, 1, [])
                : bytes === undefined
                  ? noGroups || (unknown && key !== "optimizable")
                    ? "Press ↵ to see what can come back in Free Disk."
                    : unknown
                      ? // Draft words for Yukun.
                        "See what can come back without deleting: press ↵."
                      : "## Asking Mint…"
                  : picture(
                      formatCompact(bytes),
                      SENTENCES[row.bucket as "optimizable" | "rebuildable"],
                      color,
                      bytes,
                      [other ?? 0],
                    )
            }
            metadata={facts(
              where.map((place) => ({ title: place.title, text: formatCompact(place.bytes) })),
              { value: row.on ? `On · ${row.detail ?? "hourly when idle"}` : tag, on: row.on },
              true,
            )}
          />
        }
        actions={
          <ActionPanel>
            <Action
              title={`Open ${row.bucket === "optimizable" ? "Optimizable" : "Safe to Clean"}`}
              icon={Icon.HardDrive}
              onAction={open("mint-scan", "Free Disk", { bucket: key })}
            />
            <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
            {/* With no answer from Mint, its rows read Off whatever Mint holds: nothing to turn on or off yet. */}
            <DiskCareToggle row={row} write={write} locked={locked || !care.data} />
            {lockedCare}
            {tail}
          </ActionPanel>
        }
      />
    );
  };

  const memoryOn = care.data?.memory?.enabled === true;
  const memoryTag = locked
    ? "Locked"
    : !care.data
      ? waitingText(careRead)
      : care.data.memory?.available === true
        ? memoryOn
          ? "On"
          : "Off"
        : "Set in Mint";
  const piles = memory.data?.piles;

  return (
    <List
      // Kept answers are drawn at once and read again behind them; the bar shows only while a section has none.
      isLoading={
        (status.isLoading && !status.data) ||
        (care.isLoading && !care.data) ||
        (memory.isLoading && !memory.data) ||
        Boolean(heldLook) ||
        busy
      }
      isShowingDetail
      navigationTitle="Mac Status"
      searchBarPlaceholder={placeholder}
      selectedItemId={asked}
      onSelectionChange={(id) => {
        onRow?.(id ?? undefined);
        if (id !== asked) setAsked(undefined);
      }}
    >
      {setupDone ? null : (
        <List.Section title="Mint">
          <List.Item
            id="setup"
            icon={Icon.AppWindow}
            title="Finish Setting Up Mint"
            detail={<List.Item.Detail markdown={`## Finish setting up Mint\n\n${SENTENCES.setup}`} />}
            actions={
              <ActionPanel>
                <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section
        title="Disk"
        subtitle={getBack !== undefined ? `${formatCompact(getBack)} can come back` : totalUnknown ? "—" : undefined}
      >
        {rows
          .filter((row) => row.bucket !== "clutter")
          .map((row) =>
            row.bucket === "optimizable"
              ? diskItem(row, optimizable, safeToClean)
              : diskItem(row, safeToClean, optimizable),
          )}
      </List.Section>
      <List.Section title="Memory" subtitle={idle === undefined ? undefined : `${formatCompact(idle)} idle`}>
        <List.Item
          id="memory"
          icon={{ source: Icon.CircleFilled, tintColor: PILE_COLORS.idle }}
          title="Idle apps"
          accessories={[
            { text: idle === undefined ? waitingText(readPhase(memory)) : formatCompact(idle) },
            careTag(memoryTag, memoryOn),
          ]}
          detail={
            <List.Item.Detail
              markdown={
                idle === undefined
                  ? memoryFailed
                    ? `## ${memoryFailed.title}\n\n${escapeMarkdown(memoryFailed.text)}`
                    : "## Asking Mint…"
                  : picture(formatCompact(idle), SENTENCES.idle, PILE_COLORS.idle, idle, [
                      piles?.inUseBytes ?? 0,
                      piles?.keepBytes ?? 0,
                    ])
              }
              metadata={facts(
                [
                  ...(memory.data?.usedBytes && memory.data.totalBytes
                    ? [
                        {
                          title: "In use",
                          text: `${formatCompact(memory.data.usedBytes)} of ${formatCompact(memory.data.totalBytes)}`,
                        },
                      ]
                    : []),
                  ...(piles?.inUseBytes !== undefined
                    ? [{ title: "Apps you're using", text: formatCompact(piles.inUseBytes) }]
                    : []),
                  ...(piles?.keepBytes !== undefined
                    ? [{ title: "macOS and protected", text: formatCompact(piles.keepBytes) }]
                    : []),
                ],
                {
                  value: memoryOn ? `On · from ${care.data?.memory?.threshold ?? 92}%` : memoryTag,
                  on: memoryOn,
                },
              )}
            />
          }
          actions={
            <ActionPanel>
              <Action title="Open Free Memory" icon={Icon.MemoryChip} onAction={open("mint-memory", "Free Memory")} />
              <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
              <MemoryCareActions care={freshCare(care.data, care.isLoading, care.error)} write={write as CareWrite} />
              {lockedCare}
              {tail}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Files" subtitle={toSortLine}>
        {careRead === "asking" && !folderList ? <AskingMintRow title="Asking Mint for its folders…" /> : null}
        {filesFailed ? (
          <List.Item
            id="files-failed"
            icon={{ source: Icon.Warning, tintColor: Color.SecondaryText }}
            title={filesFailed.title}
            accessories={[{ text: "—" }]}
            detail={<List.Item.Detail markdown={`## ${filesFailed.title}\n\n${escapeMarkdown(filesFailed.text)}`} />}
            actions={
              <ActionPanel>
                <Action
                  title="Try Again"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refresh}
                />
                <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
              </ActionPanel>
            }
          />
        ) : null}
        {(folderList ?? []).map((folder) => {
          const name = folder.path.split("/").filter(Boolean).pop() ?? folder.path;
          const toSort = toSortOf(folder.path);
          const text = folderText(folder.path, care.data);
          const on = text !== "Off" && text !== "…" && text !== "Locked";
          const inPlace = previews.data?.[folder.path]?.result?.alreadyInPlaceCount ?? 0;
          // Its dry run ended without an answer: say so, not "…" for good.
          const countFailed = toSort === undefined ? previews.data?.[folder.path]?.failed : undefined;
          return (
            <List.Item
              key={folder.path}
              id={`folder:${folder.path}`}
              icon={{ fileIcon: folder.path }}
              title={name}
              accessories={[
                { text: countFailed ? "—" : folderStatus(toSort) },
                careTag(on ? text.replace(/ at .*/, "") : text, on),
              ]}
              detail={
                <List.Item.Detail
                  markdown={
                    toSort === undefined
                      ? countFailed
                        ? `## ${escapeMarkdown(name)}\n\n${escapeMarkdown(countFailed)}`
                        : "## Asking Mint…"
                      : picture(
                          toSort === 0 ? "Tidy" : `${toSort.toLocaleString("en-US")} to sort`,
                          SENTENCES.folder,
                          TIER_COLORS.keep,
                          toSort,
                          [inPlace],
                        )
                  }
                  metadata={facts(
                    [
                      { title: "Folder", text: folder.path.replace(/^\/Users\/[^/]+/, "~") },
                      ...(inPlace ? [{ title: "Already in place", text: plural(inPlace, "file") }] : []),
                    ],
                    { value: text, on },
                  )}
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title={`Open ${name}`}
                    icon={Icon.Folder}
                    onAction={open("mint-organize", "Organize a Folder", { folder: folder.path })}
                  />
                  <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                  <FolderCareActions path={folder.path} care={care.data} write={write} />
                  {lockedCare}
                  {tail}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

/** An ISO time as milliseconds, or undefined when there is none. */
function parsedTime(value: string | undefined): number | undefined {
  const at = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : undefined;
}

/** Where Free Disk keeps its own Scan, by the halves of Optimizable this Mint answers. */
function freeDiskKey(version: MintCLIVersion): string {
  return `${FREE_DISK_ANSWER}:${version.capabilities?.includes("surface.optimizable.v1") ? 2 : 1}`;
}

/** What Mac Status takes from Free Disk's kept answers (`newerFreeDiskLook`). */
type FreeDiskLook = {
  figures: ReturnType<typeof freeDiskFigures>;
  optimizable?: number;
  optimizableParts: FigurePart[];
};

/**
 * Free Disk's kept answer (the Scan Raycast itself ran, kept an hour for reopening) as Mac Status's Safe to clean
 * (`figures`; which of it and Mint's last Scan counts is Free Disk's rule, `statusSavedLook`), and Optimizable as Free
 * Disk lists it (`optimizable`: the kept answer's copies or a look kept alone, `keptCopies`, round 9) with what it adds
 * up to. Read as Free Disk reads them (`keptOnOpen`): within their hour, less what a clean took out of the answer, none
 * of it while a clean still runs.
 */
function newerFreeDiskLook(
  version: MintCLIVersion,
  diskRun: { run: DiskRun; phase: RunPhase<DiskClean> } | undefined,
): FreeDiskLook {
  const grouped = version.capabilities?.includes("surface.groups.v1") ?? false;
  const savedRows = version.capabilities?.includes("surface.saved.v1") ?? false;
  const keptKey = freeDiskKey(version);
  const now = Date.now();
  const kept = keptOnOpen(readRecent<FreeDiskAnswer>(keptKey), lastRunEnded(), diskRun, now);
  const copies = keptCopies({ kept, alone: readRecent<CopiesLook>(copiesLookKey(keptKey)), now });
  return {
    // Mint has scanned since: Free Disk no longer acts on its own answer, and lists that Scan.
    figures: freeDiskFigures(kept, grouped, savedRows && !!kept && mintScannedSince(kept.at, lastMintScan()?.at)),
    optimizable: keptOptimizable(copies, grouped),
    optimizableParts: keptOptimizableParts(copies, grouped),
  };
}
