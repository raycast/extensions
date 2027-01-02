// Free Disk in two panes (Yukun approved the canvas on 2026-11-23: "Yes, build it"; DZG-912). Left: the Scan row and
// the buckets in the Disk page's order, each with its size and how many are chosen. Right: the bucket's items, as the
// Disk page lists them (a tick, the app's icon or a folder, Mint's name for the item, its path cut in the middle, its
// size), under one line with the bucket's name, size and chosen count; what the bucket is, its kinds and its facts
// come after the last row.
//
// Her words, 2026-11-23: "free disk 的话，我希望它是左右分分的。左边的话是列出不同的 bucket，然后右面是列出这个 bucket 中所有的文件";
// then, on the first build, whose head and Metadata left no room for a single row: "右面列出来具体的内容……就像我们正式 app
// 的时候，把那些文件具体都列出来".
//
// Raycast's detail pane is markdown, so the rows are SVG images. The rows are drawn up to `ROWS_DRAWN_MOST`,
// `ROWS_PER_PAGE` to an image, so no image is taller than `PAGE_MOST` (Yours had 977 rows on 2026-11-23). The pages are written compactly: one group per
// column, each row only its coordinates and words. Pure, so the tests measure exactly what the command draws.

import { formatCompact, plural, whyAndWhere } from "./mint-cli";
import { chipsOf, keepRemovable } from "./mint-panes";
import type { BucketKey, Entry } from "./mint-panes";
import { scannedAgo } from "./recent-answer";
import { diskTotal } from "./mint-saved";
import { allTickedOf, planTitle } from "./free-disk-list";
import type { Part, Section, Status } from "./free-disk-list";
import { PANE_WIDTH, escapeXML, fitText, markdownImage, palette, textWidth } from "./mint-visuals";
import type { Appearance } from "./mint-visuals";

/** The left pane's first row: Mint's Scan, its age, and ↵ to scan again. */
export const SCAN_ROW = "scan";
export type PaneKey = BucketKey | typeof SCAN_ROW;

/**
 * Rows per image (2026-11-23): 30 rows of 36 pt, the Disk page's density, so an image is at most `PAGE_MOST` (1,177 pt)
 * tall, the first with the head over its rows. Raycast was not trusted with taller data images.
 */
export const ROWS_PER_PAGE = 30;
const ROW_STEP = 36;
const W = PANE_WIDTH;
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif";
/** The kinds bar: each kind the bucket's colour at a lighter strength, largest first (the canvas's shades). */
const SHADES = [1, 0.62, 0.42, 0.3, 0.22, 0.17, 0.13, 0.1, 0.08];

type Receipt = { bytes: number; text: string };
type Ink = ReturnType<typeof palette>;

/** What each bucket is, in a sentence (drafts for Yukun, from the approved canvas). */
export const BLURBS: Record<BucketKey, string> = {
  optimizable: "Space back without deleting a single file. Everything works as before.",
  safeToClean:
    "Caches, build output, old logs and leftovers of removed apps. Your apps rebuild what they need on their own.",
  yours: "Your own files, apps, conversations and media. Choose what you no longer need; it goes to the Trash.",
  look: "What Mint did not sort. Choose what you no longer need; it goes to the Trash.",
  keep: "What Mint leaves as it is: in use right now, or yours to keep.",
};

const percent = (share: number) => Math.floor(Math.min(1, Math.max(0, share)) * 100);
const count = (value: number) => value.toLocaleString("en-US");
const green = (appearance: Appearance) => (appearance === "light" ? "#1E9E57" : "#3DDC84");

// ---------------------------------------------------------------------------
// The left pane.
// ---------------------------------------------------------------------------

export type LeftIcon = { kind: "dot" } | { kind: "ring"; share: number } | { kind: "check" } | { kind: "clock" };
export type LeftTag = { text: string; tone: "bucket" | "plain" | "done" };
export type LeftRow = { key: BucketKey; title: string; color: string; size: string; tag?: LeftTag; icon: LeftIcon };

/**
 * A bucket's row on the left: its size and how many of its items are chosen ("45"); while a run takes it, how many it
 * has done; after, what came back; with nothing known, what ↵ does there.
 *
 * The chip is the count alone (VM walk 12-03 V-C1, a draft for Yukun): Raycast never shortens a row's title, so on
 * "Safe to clean" with its size there is room for about 27 pt of chip at the normal window width, and "20 of 20" was
 * cut to "20 of". The pane's first line keeps "45 of 45 chosen" (`headCaption`). test/free-disk-chip-fits.test.mts.
 */
export function leftRow(
  section: Section,
  context: {
    scanning?: number;
    running?: { done: number; total: number; share: number };
    receipt?: Receipt;
    /** Optimizable's figure in the Disk total while Free Disk lists none of its own: the Disk page's (`diskTotal`). */
    counted?: number;
  } = {},
): LeftRow {
  const base = { key: section.key, title: section.title, color: section.color };
  const size = section.state === "rows" ? formatCompact(section.bytes) : "—";
  if (context.running) {
    return {
      ...base,
      size,
      icon: { kind: "ring", share: context.running.share },
      tag: { text: count(context.running.done), tone: "bucket" },
    };
  }
  switch (section.state) {
    case "freed":
      return {
        ...base,
        size: "—",
        icon: { kind: "check" },
        tag: context.receipt ? { text: `−${formatCompact(context.receipt.bytes)}`, tone: "done" } : undefined,
      };
    case "scanning":
      return {
        ...base,
        size: `${percent(context.scanning ?? 0)}%`,
        icon: { kind: "ring", share: context.scanning ?? 0 },
      };
    case "reading":
      return { ...base, size: "…", icon: { kind: "clock" } };
    case "offer":
      return {
        ...base,
        // The figure the Disk total counts, as Mac Status's row shows it; "—" when it counts nothing (V-T1, 12-03).
        size: context.counted ? formatCompact(context.counted) : "—",
        icon: { kind: "dot" },
        tag: { text: "Scan", tone: "plain" },
      };
    case "nothing":
      return { ...base, size: "None", icon: { kind: "dot" } };
    default:
      return {
        ...base,
        size,
        icon: { kind: "dot" },
        tag:
          section.key === "keep" && !removableCount(section)
            ? { text: `${count(section.rows.length)} stay`, tone: "plain" }
            : { text: count(section.ticked), tone: "bucket" },
      };
  }
}

/** Keep's rows Mint says the person may remove (Mint 1.2.8); none from an older Mint, whose Keep is read-only. */
export function removableCount(section: Pick<Section, "key" | "rows">): number {
  return section.key === "keep" ? section.rows.filter((row) => keepRemovable(row.entry)).length : 0;
}

/**
 * The Disk page's Optimizable figure (`bytes`), when the page drew it (`at`) and when Mint last looked at copies
 * (`copiesAt`): Optimizable's part of the Disk total until Free Disk lists a copies look of its own (`diskTotal`).
 */
export type PageFigure = {
  bytes?: number;
  at?: number;
  copiesAt?: number;
  /** The figure is what the last Optimize from Raycast left, not the page's (`optimizableFigure`). */
  left?: boolean;
};

/** A bucket's part of the Disk total: its listed rows (none after a look that found none, or a run that took all). */
const listedPart = (section: Section | undefined) =>
  section && (section.state === "rows" || section.state === "nothing" || section.state === "freed")
    ? section.bytes
    : undefined;

/**
 * Free Disk's Disk total, by the rule Mac Status shows (`diskTotal`, Yukun 2026-12-03, V-T1): Optimizable + Safe to
 * clean, from the rows listed, Optimizable from the Disk page's figure while Free Disk lists no copies look. Yours,
 * What Mint did not sort and Keep stay listed with their own sizes and are never in it.
 */
export function freeDiskTotal(sections: Section[], page: PageFigure = {}) {
  return diskTotal({
    looked: listedPart(sections.find((section) => section.key === "optimizable")),
    page: page.bytes,
    pageAt: page.at,
    copiesAt: page.copiesAt,
    safeToClean: listedPart(sections.find((section) => section.key === "safeToClean")),
  });
}

/**
 * What can come back: the Disk total's bytes (`freeDiskTotal`). None when it cannot be said: no part known, or a part
 * not looked at and the rest 0. 0 only when both parts were looked at and hold nothing.
 */
export function freeableBytes(sections: Section[], page: PageFigure = {}): number | undefined {
  return freeDiskTotal(sections, page).getBack;
}

/**
 * The Disk section's line on the left, once anything is listed: what can come back; "Nothing to free at this Scan" only
 * when both parts were looked at and hold 0; "—" when a part was not looked at and nothing known can come back.
 */
export function diskLine(sections: Section[], page: PageFigure = {}): string | undefined {
  if (!sections.some((section) => section.state === "rows" || section.state === "freed")) return undefined;
  const bytes = freeableBytes(sections, page);
  if (bytes === undefined) return "—";
  return bytes > 0 ? `${formatCompact(bytes)} can come back` : "Nothing to free at this Scan";
}

// ---------------------------------------------------------------------------
// The right pane: what each part says.
// ---------------------------------------------------------------------------

/** A line over the pane: a run or a look under way (with its bar), or what just happened. */
export type Banner = { text: string; share?: number; tone: "plain" | "done" | "run"; color?: string };

/**
 * The banner over a pane (drafts for Yukun): a clean on its own bucket and on the Scan row; a look on the buckets it
 * fills, the last Scan staying listed meanwhile; Mint's last Scan on its way; what a run gave back; a Scan that just
 * finished. Nothing otherwise.
 */
export function paneBanner(
  key: PaneKey,
  input: {
    status: Status;
    run?: { key: BucketKey; verb: string; done: number; total: number; share: number; color: string };
    /** The share of each bucket's look while it runs. */
    scanning: Partial<Record<BucketKey, number>>;
    /** The bucket lists rows. */
    hasRows?: boolean;
    receipt?: Receipt;
  },
): Banner | undefined {
  const { status, run } = input;
  if (run && (key === SCAN_ROW || key === run.key)) {
    return {
      text: `${run.verb} · ${count(run.done)} of ${count(run.total)} · ${percent(run.share)}%`,
      share: run.share,
      tone: "run",
      color: run.color,
    };
  }
  if (key === SCAN_ROW) {
    if (status.kind === "scanning") return { text: status.title, share: status.share ?? 0, tone: "plain" };
    if (status.kind === "finished") return { text: "Scan finished just now", tone: "done" };
    if (status.kind === "reading") return { text: status.title, tone: "plain" };
    return undefined;
  }
  const share = input.scanning[key];
  if (share !== undefined) {
    return {
      text: input.hasRows
        ? `Scanning ${percent(share)}% · showing the last Scan meanwhile`
        : `Scanning ${percent(share)}%`,
      share,
      tone: "plain",
    };
  }
  if (status.kind === "reading" && key !== "optimizable") return { text: status.title, tone: "plain" };
  if (input.receipt && input.hasRows)
    return { text: `${formatCompact(input.receipt.bytes)} ${input.receipt.text}`, tone: "done" };
  if (status.kind === "finished" && input.hasRows) return { text: "Scan finished just now", tone: "done" };
  return undefined;
}

/** A bucket with no rows to list: what it shows instead (drafts for Yukun). */
export type Message = {
  icon: "sparkle" | "check" | "search" | "clock";
  title: string;
  figure?: string;
  caption?: string;
  lines: string[];
  hint?: string;
};

/**
 * Where more can go after a run took every row of `key`: the largest part of the Disk total still listed (Optimizable,
 * Safe to clean); only when neither is, the largest other bucket with rows (Yours, or an older Mint's Needs a look).
 * Keep never. Yukun, 2026-12-03 (F29, "Apply all suggestions"): the hint names the total's parts, as the total does.
 */
export function moreToGo(
  sections: Section[],
  key: BucketKey,
): { key: BucketKey; bytes: number; title: string } | undefined {
  const left = sections
    .filter((other) => other.key !== key && other.key !== "keep" && other.state === "rows" && other.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  const more = left.find((other) => other.key === "optimizable" || other.key === "safeToClean") ?? left[0];
  return more ? { key: more.key, bytes: more.bytes, title: more.title } : undefined;
}

/** The hint under a run's receipt (F29, 12-03): a part of the total "can come back"; Yours is there to look through. */
function moreHint(more: { key: BucketKey; bytes: number; title: string }): string {
  const size = formatCompact(more.bytes);
  if (more.key === "optimizable" || more.key === "safeToClean") return `${size} more can come back in ${more.title}.`;
  if (more.key === "yours") return `${size} in Yours to look through.`;
  // An older Mint's Needs a look (no groups stated): no approved words yet, so the 12-03 line stays.
  return `${size} more can be freed in ${more.title}.`;
}

/**
 * What a bucket without rows says: Optimizable's offer to look, a bucket nothing has filled yet, one the last look
 * found empty, Mint's last Scan on its way, or the receipt of a run that took every row, with where more can go.
 */
export function bucketMessage(
  section: Section,
  input: {
    busy: boolean;
    scanning?: number;
    receipt?: Receipt;
    /** How the run that emptied the bucket freed it. */
    how?: Part["how"];
    /** Where more can go (`moreToGo`): a part of the Disk total, else Yours. */
    more?: { key: BucketKey; bytes: number; title: string };
    /** How many items the run took. */
    gone?: number;
    /** Optimizable: what Mint's Disk page found, while Mint has not looked at copies since. */
    pageBytes?: number;
  },
): Message {
  const optimizable = section.key === "optimizable";
  const look = input.scanning !== undefined ? `Scanning ${percent(input.scanning)}%…` : undefined;
  const wait = input.busy ? "Ready when the run under way is done." : undefined;
  if (section.state === "freed") {
    // Optimize deletes nothing, so its files are never "gone" (2026-12-30; the words are a draft for Yukun).
    const came =
      input.how === "optimize"
        ? `${plural(input.gone ?? 0, "file")} ${input.gone === 1 ? "takes" : "take"} less space.`
        : `${plural(input.gone ?? 0, "item")} gone.`;
    const gone = input.receipt ? input.receipt : { bytes: 0, text: "freed" };
    const what =
      input.how === "trash"
        ? "They are in the Trash, so they can come back."
        : input.how === "optimize"
          ? "Nothing was deleted, and every file works as before."
          : "Your apps rebuild what they need on their own.";
    return {
      icon: "check",
      title: section.title,
      figure: formatCompact(gone.bytes),
      caption: gone.text,
      lines: [input.gone ? `${came} ${what}` : what],
      hint: input.more ? moreHint(input.more) : undefined,
    };
  }
  if (section.state === "reading") {
    return { icon: "clock", title: "Reading Mint's last Scan…", lines: [BLURBS[section.key]] };
  }
  if (section.state === "nothing") {
    return {
      icon: optimizable ? "sparkle" : "search",
      title: optimizable ? "Nothing to optimize right now" : "Nothing here at the last Scan",
      lines: [BLURBS[section.key]],
      hint: look ?? wait ?? "Press ↵ to scan again.",
    };
  }
  return {
    icon: optimizable ? "sparkle" : "search",
    title: optimizable ? "See what can come back without deleting" : "See what can come back",
    lines: [
      BLURBS[section.key],
      ...(input.pageBytes ? [`Mint's Disk page last found ${formatCompact(input.pageBytes)} here.`] : []),
    ],
    hint: look ?? wait ?? "Press ↵ to scan.",
  };
}

/**
 * The Scan row's pane: one bar per bucket under the Scan's figure. `counted`: the bar is a part of the figure, the Disk
 * total (Optimizable and Safe to clean, 12-03 V-T1); the others (Yours, Keep) are drawn under a hairline, with `apart`
 * under them (Yukun, 2026-12-04: "disk scan 它应该是个全部的对吧"; the four bars had added up to more than the figure).
 */
export type ScanBar = { title: string; color: string; note: string; figure: string; bytes: number; counted: boolean };
export type ScanSummary = { figure: string; caption: string; blurb: string; bars: ScanBar[]; apart?: string };

/** The line under Yours' and Keep's bars (approved word for word, Yukun 2026-12-04). */
export const APART_LINE = "Yours and Keep go only when you choose them.";
/** The bars the Scan's figure counts: the Disk total's two parts (`freeDiskTotal`). */
const COUNTED: BucketKey[] = ["optimizable", "safeToClean"];

/** What the Scan row's pane says, in every state (drafts for Yukun, from the approved canvas). */
export function scanSummary(input: {
  status: Status;
  sections: Section[];
  now: number;
  listedAt?: number;
  scanning: Partial<Record<BucketKey, number>>;
  receipts: Partial<Record<BucketKey, Receipt>>;
  run?: { key: BucketKey; title: string; verb: string; done: number; total: number };
  /** The Disk page's Optimizable figure (`freeDiskTotal`). */
  page?: PageFigure;
}): ScanSummary {
  const { status, sections, run } = input;
  const total = freeDiskTotal(sections, input.page);
  const freeable = total.getBack;
  const listed = sections.some((section) => section.state === "rows" || section.state === "freed");
  const ago = input.listedAt === undefined ? undefined : scannedAgo(input.listedAt, input.now);
  // "None" only when both parts were looked at and hold 0 (`diskTotal`); "—" when that cannot be said.
  const canFree = freeable === undefined ? "—" : freeable > 0 ? formatCompact(freeable) : listed ? "None" : "—";
  let summary: Omit<ScanSummary, "bars">;
  if (run) {
    summary = {
      figure: `${count(run.done)} of ${count(run.total)}`,
      caption: run.verb.toLowerCase(),
      blurb: `Space from ${run.title} is on its way back. Everything else stays listed.`,
    };
  } else if (status.kind === "scanning") {
    summary = {
      figure: `${percent(status.share ?? 0)}%`,
      caption: "scanned",
      blurb: listed
        ? "The last Scan stays listed in every bucket until this one finishes."
        : "Every bucket fills in as soon as it finishes.",
    };
  } else if (status.kind === "reading") {
    summary = { figure: "…", caption: "reading", blurb: "Mint's last Scan is on its way." };
  } else if (status.kind === "cleaned") {
    const back = Object.values(input.receipts)
      .filter((receipt): receipt is Receipt => Boolean(receipt))
      .map((receipt) => `${formatCompact(receipt.bytes)} ${receipt.text}`)
      .join(" · ");
    summary = { figure: canFree, caption: "more can come back", blurb: `${back}.` };
  } else if (status.kind === "finished") {
    summary = { figure: canFree, caption: "can come back", blurb: "Fresh from the Scan you just ran." };
  } else if (status.kind === "fresh" || status.kind === "older") {
    summary = {
      figure: canFree,
      caption: "can come back",
      blurb: ago
        ? `Found by Mint's Scan ${ago}. Press ↵ to scan again for what's there now.`
        : "Press ↵ to scan again for what's there now.",
    };
  } else {
    summary = { figure: "—", caption: "nothing to show yet", blurb: "Press ↵ to see what can come back." };
  }
  const bars = sections.map((section): ScanBar => {
    const receipt = input.receipts[section.key];
    const share = input.scanning[section.key];
    // Optimizable with no look of Free Disk's listed: the Disk page's figure when the total counts it (V-T1, 12-03).
    const counted =
      section.key === "optimizable" && (section.state === "offer" || section.state === "scanning") && total.optimizable
        ? total.optimizable
        : undefined;
    const note =
      share !== undefined && section.state !== "rows"
        ? `scanning ${percent(share)}%`
        : section.state === "rows"
          ? section.key === "keep"
            ? removableCount(section)
              ? `${count(section.ticked)} of ${count(removableCount(section))} chosen`
              : "stays as it is"
            : `${count(section.ticked)} of ${count(section.rows.length)} chosen`
          : section.state === "freed"
            ? (receipt?.text ?? "freed")
            : section.state === "reading"
              ? "reading…"
              : section.state === "nothing"
                ? "nothing found"
                : counted
                  ? input.page?.left
                    ? "left after the last run"
                    : "from Mint's Disk page"
                  : "not scanned yet";
    return {
      title: section.title,
      color: section.color,
      note,
      figure:
        section.state === "rows"
          ? formatCompact(section.bytes)
          : section.state === "freed" && receipt
            ? `−${formatCompact(receipt.bytes)}`
            : counted
              ? formatCompact(counted)
              : "—",
      bytes: section.state === "rows" ? section.bytes : (counted ?? 0),
      counted: COUNTED.includes(section.key),
    };
  });
  return { ...summary, bars, ...(bars.some((bar) => !bar.counted) ? { apart: APART_LINE } : {}) };
}

/** One fact under the pane: words, or a tag. */
export type Fact = { title: string; text?: string; tag?: { text: string; on: boolean } };

/** The facts under each pane, as the canvas lists them (drafts for Yukun). */
export function paneFacts(
  key: PaneKey,
  input: {
    section?: Section;
    now: number;
    listedAt?: number;
    /** This pane's look (the Scan row: any look) runs. */
    scanning: boolean;
    /** Every row Mint answered, Keep's included. */
    itemsFound: number;
    autoCare?: "On" | "Off" | "Locked";
    receipt?: Receipt;
  },
): Fact[] {
  const { section } = input;
  const lastScan: Fact = {
    title: "Last Scan",
    text: input.scanning
      ? "a new one is running"
      : input.listedAt === undefined
        ? "none yet"
        : scannedAgo(input.listedAt, input.now),
  };
  const autoCare: Fact[] = input.autoCare
    ? [{ title: "Auto Care", tag: { text: input.autoCare, on: input.autoCare === "On" } }]
    : [];
  const chosen = (): Fact => ({
    title: "Chosen",
    text: section
      ? `${count(section.ticked)} of ${count(section.rows.length)} · ${formatCompact(section.tickedBytes)}`
      : "",
  });
  switch (key) {
    case SCAN_ROW:
      return [
        lastScan,
        { title: "Items found", text: count(input.itemsFound) },
        { title: "Scan again", text: "↵ here · ⌘R on a bucket" },
      ];
    case "optimizable":
      return [
        { title: "Deletes", text: "Nothing" },
        // The same "Last Scan" as every pane and Mac Status (round 15: it read the copies look's time, "10 min ago",
        // beside the footer's "32 min ago").
        lastScan,
        ...(section?.state === "rows" ? [chosen()] : []),
        ...autoCare,
      ];
    case "safeToClean":
      return [
        section?.state === "freed" && input.receipt
          ? { title: "Freed", text: formatCompact(input.receipt.bytes) }
          : chosen(),
        lastScan,
        ...autoCare,
      ];
    case "yours":
    case "look":
      return [chosen(), { title: "Goes to", text: "the Trash, so it can come back" }, lastScan];
    case "keep":
      // Mint 1.2.8: third-party rows the person may move to the Trash; macOS's stay. An older Mint: read-only.
      if (section && removableCount(section)) {
        return [
          {
            title: "Chosen",
            text: `${count(section.ticked)} of ${count(removableCount(section))} · ${formatCompact(section.tickedBytes)}`,
          },
          { title: "Goes to", text: "the Trash, so it can come back" },
          { title: "Items", text: `${count(section.rows.length)} · ${formatCompact(section.bytes)}` },
          lastScan,
        ];
      }
      return [
        { title: "Frees", text: "Nothing; Mint leaves these as they are" },
        { title: "Items", text: section ? `${count(section.rows.length)} · ${formatCompact(section.bytes)}` : "" },
        lastScan,
      ];
  }
}

// ---------------------------------------------------------------------------
// The actions of what is selected.
// ---------------------------------------------------------------------------

export type ActionKind =
  | "free"
  | "parts"
  | "conversations"
  | "deletePermanently"
  | "choose"
  | "tickAll"
  | "scanGroup"
  | "rescan"
  | "autoCare"
  | "openMint"
  | "showItems";
export type PaneAction = { kind: ActionKind; title: string };

/** What ↵ scans, in a bucket's own words (Title Case for the action). */
export const SCAN_TITLES: Record<BucketKey, string> = {
  optimizable: "Optimizable",
  safeToClean: "Safe to Clean",
  yours: "Yours",
  look: "to Review",
  keep: "Again",
};

/**
 * The actions of the selected row, in order. Raycast gives the first two ↵ and ⌘↵ and hides any key they declare,
 * so in a bucket's panel Open Mint takes ⌘↵ and Choose Items… (⌘T), Choose All (⌘⇧T), Scan Again (⌘R) and Auto Care
 * (⌘⇧A) keep their own keys. ↵ cleans the bucket's chosen items; with none chosen, ↵ opens Choose Items….
 */
export function paneActions(
  key: PaneKey,
  input: {
    section?: Section;
    /** The bucket's chosen items Mint can act on now. */
    part?: Part;
    /** A run goes on. */
    busy: boolean;
    /** Any look runs, or Mint's last Scan is on its way: no new Scan meanwhile. */
    lookOn: boolean;
    /** This bucket's own look runs. */
    ownLook: boolean;
    /** Optimizable's rows need a look again before anything is optimized. */
    needsLook: boolean;
    /** The Scan row's ↵ ("Scan" with nothing listed). */
    scanTitle?: string;
  },
): PaneAction[] {
  const openMint: PaneAction = { kind: "openMint", title: "Open Mint" };
  const autoCare: PaneAction = { kind: "autoCare", title: "Auto Care…" };
  const canScan = !input.busy && !input.lookOn;
  const rescan = (title = "Scan Again"): PaneAction[] => (canScan ? [{ kind: "rescan", title }] : []);
  if (key === SCAN_ROW) {
    return canScan ? [...rescan(input.scanTitle), autoCare, openMint] : [openMint, autoCare];
  }
  const rows = input.section?.state === "rows" ? input.section.rows : [];
  // Keep from an older Mint, or with no row that can go: read-only, as the Disk page's was before 1.2.8.
  if (key === "keep" && !removableCount({ key, rows })) {
    return rows.length ? [openMint, { kind: "showItems", title: "Show Items…" }, ...rescan()] : [openMint, ...rescan()];
  }
  // Keep with rows that can go: Yours' actions, to the Trash only, and no Auto Care (it never touches Keep).
  if (key === "keep") return yoursActions(key, input, rows).filter((action) => action.kind !== "autoCare");
  return yoursActions(key, input, rows);
}

function yoursActions(key: BucketKey, input: Parameters<typeof paneActions>[1], rows: Section["rows"]): PaneAction[] {
  const openMint: PaneAction = { kind: "openMint", title: "Open Mint" };
  const autoCare: PaneAction = { kind: "autoCare", title: "Auto Care…" };
  const canScan = !input.busy && !input.lookOn;
  const rescan = (title = "Scan Again"): PaneAction[] => (canScan ? [{ kind: "rescan", title }] : []);
  const section = input.section;
  const choose: PaneAction = { kind: "choose", title: "Choose Items…" };
  if (input.busy) return rows.length ? [openMint, autoCare, choose] : [openMint, autoCare];
  const allTicked = allTickedOf(key, rows);
  const tickAll: PaneAction = { kind: "tickAll", title: allTicked ? "Leave Out All" : "Choose All" };
  if (input.ownLook) return rows.length ? [choose, openMint, tickAll, autoCare] : [openMint, autoCare];
  if (!section || section.state === "reading" || section.state === "scanning") return [openMint, autoCare];
  if (section.state === "freed") return [...rescan(), openMint, autoCare];
  const scanGroup: PaneAction = { kind: "scanGroup", title: `Scan ${SCAN_TITLES[key]}` };
  if (section.state !== "rows") {
    return canScan ? [scanGroup, openMint, ...rescan("Scan Every Bucket"), autoCare] : [openMint, autoCare];
  }
  const tail = [tickAll, ...rescan(), autoCare];
  if (input.needsLook && canScan) return [scanGroup, openMint, choose, ...tail];
  if (input.part) {
    const yours = key === "yours" || key === "look";
    return [
      { kind: "free", title: planTitle([input.part]) },
      openMint,
      choose,
      ...tail,
      ...(yours
        ? [
            {
              kind: "deletePermanently" as const,
              title: `Delete ${plural(input.part.entries.length, "Item")} Permanently`,
            },
          ]
        : []),
    ];
  }
  return [choose, openMint, ...tail];
}

/** The Choose Items list's line: how many are chosen and what they hold. */
export function chooseLine(section: Pick<Section, "rows">): string {
  const chosen = section.rows.filter((row) => row.ticked);
  const bytes = chosen.reduce((sum, row) => sum + row.entry.bytes, 0);
  return `${count(chosen.length)} of ${count(section.rows.length)} chosen · ${formatCompact(bytes)}`;
}

// ---------------------------------------------------------------------------
// The pictures.
// ---------------------------------------------------------------------------

export type Picture = { svg: string; height: number };

/** Pictures as Raycast markdown, one image each, top to bottom. */
export function picturesMarkdown(pictures: Picture[], alt = ""): string {
  return pictures.map((picture) => markdownImage(picture.svg, W, picture.height, alt)).join("\n\n");
}

const num = (value: number) => String(Math.round(value * 10) / 10);

function svgOpen(height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(height)}" viewBox="0 0 ${W} ${num(height)}" font-family="${FONT}">`;
}

function words(x: number, y: number, value: string, attributes = ""): string {
  return `<text x="${num(x)}" y="${num(y)}"${attributes}>${escapeXML(value)}</text>`;
}

/**
 * `value` cut in its middle to fit `room`, as the Disk page cuts a row's name and path ("Claude Des…op 代码缓存",
 * "~/Library/A…/Code Cache"), so both where it starts and what it is stay readable.
 */
export function fitMiddle(value: string, room: number, size: number, weight = 400): string {
  if (textWidth(value, size, weight) <= room) return value;
  const chars = [...value];
  const cut = (keep: number) =>
    `${chars.slice(0, Math.ceil(keep * 0.45)).join("")}…${chars.slice(chars.length - Math.floor(keep * 0.55)).join("")}`;
  let keep = chars.length;
  while (keep > 2 && textWidth(cut(keep), size, weight) > room) keep -= 1;
  return cut(keep);
}

/** `value` in lines that fit `room` at `size`, at most `most` of them (the last cut with "…"). */
export function wrapLines(value: string, room: number, size: number, most = 3): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (!line || textWidth(next, size) <= room) {
      line = next;
      continue;
    }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  const kept = lines.slice(0, most);
  kept[most - 1] = fitText(`${kept[most - 1]} ${lines.slice(most).join(" ")}`, room, size);
  return kept;
}

export function bannerPart(banner: Banner, y: number, p: Ink, appearance: Appearance): { svg: string; height: number } {
  const bar = banner.share !== undefined;
  // Two lines when it needs them: a run's line can be wider than the pane at 13 pt (the weight's extra width taken off
  // the room). "Scanning 100% · showing the last Scan meanwhile" (12-03 words) fits one.
  const lines = wrapLines(banner.text, (W - 24) / 1.035, 13, 2);
  const extra = (lines.length - 1) * 17;
  const height = (bar ? 42 : 32) + extra;
  const tint =
    banner.tone === "done" ? green(appearance) : banner.tone === "run" ? (banner.color ?? p.primary) : undefined;
  const ink = tint ?? p.primary;
  const ground = tint
    ? `<rect x="0" y="${y}" width="${W}" height="${height}" rx="8" fill="${tint}" fill-opacity="0.14"/>`
    : `<rect x="0" y="${y}" width="${W}" height="${height}" rx="8" fill="${p.surface}"/>`;
  const text = lines
    .map((line, index) => words(12, y + 20.5 + index * 17, line, ` font-size="13" font-weight="500" fill="${ink}"`))
    .join("");
  const share = Math.min(1, Math.max(0, banner.share ?? 0));
  const meterY = y + 29 + extra;
  const meter = bar
    ? `<rect x="12" y="${meterY}" width="${W - 24}" height="3" rx="1.5" fill="${p.unlit}"/><rect x="12" y="${meterY}" width="${num(Math.max(3, share * (W - 24)))}" height="3" rx="1.5" fill="${ink}"/>`
    : "";
  return { svg: `${ground}${text}${meter}`, height: height + 10 };
}

/** The figure, large and light, its unit small beside it, then the caption: "26.3 GB  can come back". */
function figurePart(figure: string, caption: string, y: number, p: Ink): string {
  const match = /^\d+%$/.test(figure) ? null : figure.match(/^([~+−-]?[\d.,]+)\s*(.*)$/u);
  const number = match ? match[1] : figure;
  const unit = match ? match[2] : "";
  let x = textWidth(number, 34, 300) * 0.93;
  let svg = words(
    0,
    y,
    number,
    ` font-size="34" font-weight="300" fill="${p.primary}" style="font-variant-numeric: tabular-nums"`,
  );
  if (unit) {
    svg += words(x + 5, y, unit, ` font-size="15" fill="${p.tertiary}"`);
    x += 5 + textWidth(unit, 15);
  }
  if (caption) svg += words(x + 12, y, fitText(caption, W - x - 12, 12.5), ` font-size="12.5" fill="${p.secondary}"`);
  return svg;
}

function titlePart(title: string, color: string, y: number, p: Ink): string {
  return `<circle cx="4" cy="${y + 9}" r="4" fill="${color}"/>${words(14, y + 13.5, fitText(title, W - 14, 13, 600), ` font-size="13" font-weight="600" fill="${p.secondary}"`)}`;
}

function linesPart(lines: string[], y: number, fill: string, weight = 400): string {
  const attributes = ` font-size="12.5" fill="${fill}"${weight !== 400 ? ` font-weight="${weight}"` : ""}`;
  return lines.map((line, index) => words(0, y + index * 17.5, line, attributes)).join("");
}

/** The kinds bar and its legend: what the bucket holds, largest first, each kind a lighter strength of its colour. */
function kindsPart(
  key: BucketKey,
  entries: Entry[],
  color: string,
  y: number,
  p: Ink,
): { svg: string; height: number } {
  const chips = chipsOf(key, entries);
  if (!chips.length) return { svg: "", height: 0 };
  const kinds =
    chips.length > SHADES.length
      ? [
          ...chips.slice(0, SHADES.length - 1),
          {
            title: `${chips.length - SHADES.length + 1} more kinds`,
            bytes: chips.slice(SHADES.length - 1).reduce((sum, chip) => sum + chip.bytes, 0),
            count: 0,
          },
        ]
      : chips;
  const total = kinds.reduce((sum, kind) => sum + kind.bytes, 0) || 1;
  const gap = 1.5;
  const room = W - gap * (kinds.length - 1);
  const raw = kinds.map((kind) => Math.max(2, (kind.bytes / total) * room));
  const scale = room / raw.reduce((sum, width) => sum + width, 0);
  let x = 0;
  let svg = "";
  kinds.forEach((kind, index) => {
    const width = raw[index] * scale;
    svg += `<rect x="${num(x)}" y="${y}" width="${num(width)}" height="8" fill="${color}" fill-opacity="${SHADES[index]}"/>`;
    x += width + gap;
  });
  // The legend, flowing over as many lines as it needs.
  let lx = 0;
  let ly = y + 30;
  kinds.forEach((kind, index) => {
    const figure = formatCompact(kind.bytes);
    const label = fitText(kind.title, 150, 12);
    const width = 12 + textWidth(label, 12) + 5 + textWidth(figure, 12) + 16;
    if (lx > 0 && lx + width > W) {
      lx = 0;
      ly += 19;
    }
    svg += `<rect x="${num(lx)}" y="${num(ly - 8.5)}" width="8" height="8" rx="2" fill="${color}" fill-opacity="${SHADES[index]}"/>`;
    svg += words(lx + 12, ly, label, ` font-size="12" fill="${p.secondary}"`);
    svg += words(lx + 12 + textWidth(label, 12) + 5, ly, figure, ` font-size="12" fill="${p.tertiary}"`);
    lx += width;
  });
  return { svg, height: ly - y + 10 };
}

/**
 * The facts a pane ends with (2026-11-23, in place of Raycast's Metadata, which took the pane's lower half and pushed
 * the rows out of view): each title on the left, its words or tag on the right, a hairline between.
 */
function factsPart(facts: Fact[], y: number, p: Ink, appearance: Appearance): { svg: string; height: number } {
  if (!facts.length) return { svg: "", height: 0 };
  let svg = "";
  facts.forEach((fact, index) => {
    const top = y + index * 30;
    if (index > 0) svg += `<path d="M0 ${top + 0.5}H${W}" stroke="${p.hairline}" stroke-width="1"/>`;
    svg += words(0, top + 19.5, fact.title, ` font-size="12.5" fill="${p.secondary}"`);
    const room = W - textWidth(fact.title, 12.5) - 24;
    if (fact.tag) {
      const tint = fact.tag.on ? green(appearance) : p.secondary;
      const width = textWidth(fact.tag.text, 12, 500) + 16;
      svg += `<rect x="${num(W - width)}" y="${top + 6}" width="${num(width)}" height="19" rx="5" fill="${tint}" fill-opacity="0.16"/>`;
      svg += words(
        W - width / 2,
        top + 19.5,
        fact.tag.text,
        ` font-size="12" font-weight="500" fill="${tint}" text-anchor="middle"`,
      );
    } else if (fact.text) {
      svg += words(
        W,
        top + 19.5,
        fitText(fact.text, room, 12.5),
        ` font-size="12.5" fill="${p.primary}" text-anchor="end"`,
      );
    }
  });
  return { svg, height: facts.length * 30 };
}

/** What a bucket's pane says over its rows, on one line: its name, then its size and how many are chosen. */
export type Head = { title: string; caption: string; banner?: Banner };

/** The line beside a bucket's name: "27.3 GB · 44 of 44 chosen"; Keep's "5.7 GB · 23 stay as they are". */
export function headCaption(section: Pick<Section, "key" | "bytes" | "rows" | "ticked">): string {
  const size = formatCompact(section.bytes);
  const removable = removableCount(section);
  if (section.key === "keep" && removable) return `${size} · ${count(section.ticked)} of ${count(removable)} chosen`;
  if (section.key === "keep") return `${size} · ${count(section.rows.length)} stay as they are`;
  return `${size} · ${count(section.ticked)} of ${count(section.rows.length)} chosen`;
}

export function paneHead(section: Section, banner?: Banner): Head {
  return { title: section.title, caption: headCaption(section), banner };
}

/** The head over a bucket's first rows: one line, then the banner while a look or a run is under way. */
function headPart(head: Head, color: string, p: Ink, appearance: Appearance): { svg: string; height: number } {
  const caption = fitText(head.caption, W - 160, 12.5);
  const room = W - 14 - textWidth(caption, 12.5) - 16;
  let svg =
    `<circle cx="4" cy="${10.5}" r="4" fill="${color}"/>` +
    words(14, 15, fitText(head.title, room, 13, 600), ` font-size="13" font-weight="600" fill="${p.primary}"`) +
    words(W, 15, caption, ` font-size="12.5" fill="${p.secondary}" text-anchor="end"`);
  let height = 28;
  if (head.banner) {
    const part = bannerPart(head.banner, height, p, appearance);
    svg += part.svg;
    height += part.height;
  }
  return { svg, height };
}

/**
 * The pane of a bucket's rows ends with what the bucket is, its kinds bar and its facts (2026-11-23: under the rows,
 * not over them, so the pane opens on the items).
 */
export function footerPicture(section: Listed, facts: Fact[], appearance: Appearance): Picture {
  const p = palette(appearance);
  let y = 14;
  let svg = `<path d="M0 0.5H${W}" stroke="${p.hairline}" stroke-width="1"/>`;
  const blurb = wrapLines(BLURBS[section.key], W, 12.5);
  svg += linesPart(blurb, y + 13, p.secondary);
  y += 13 + (blurb.length - 1) * 17.5 + 20;
  const kinds = kindsPart(
    section.key,
    section.rows.map((row) => row.entry),
    section.color,
    y,
    p,
  );
  svg += kinds.svg;
  y += kinds.height + (kinds.height ? 6 : 0);
  const listed = factsPart(facts, y, p, appearance);
  svg += listed.svg;
  y += listed.height + 4;
  return { svg: `${svgOpen(y)}${svg}</svg>`, height: y };
}

const ICONS: Record<Message["icon"], (color: string) => string> = {
  sparkle: (color) =>
    `<g transform="scale(1.5)" fill="${color}"><path d="M10 2.5l1.7 4.8 4.8 1.7-4.8 1.7L10 15.5l-1.7-4.8L3.5 9l4.8-1.7z"/><path d="M15.5 13.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/></g>`,
  check: (color) =>
    `<g transform="scale(1.5)" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="8.5"/><path d="M6.3 10.3 8.8 12.7 13.8 7.5"/></g>`,
  search: (color) =>
    `<g transform="scale(1.5)" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 17 17"/></g>`,
  clock: (color) =>
    `<g transform="scale(1.5)" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="10" r="8"/><path d="M10 5.5V10l3 2"/></g>`,
};

/** A pane with no rows: its icon, what it says, and what ↵ does; or a run's receipt, large. Its facts close it. */
export function messagePicture(
  message: Message,
  color: string,
  appearance: Appearance,
  banner?: Banner,
  facts: Fact[] = [],
): Picture {
  const p = palette(appearance);
  let y = 0;
  let svg = "";
  if (banner) {
    const part = bannerPart(banner, y, p, appearance);
    svg += part.svg;
    y += part.height + 6;
  }
  const iconColor = message.icon === "check" ? green(appearance) : message.icon === "clock" ? p.secondary : color;
  svg += `<g transform="translate(0 ${y})">${ICONS[message.icon](iconColor)}</g>`;
  y += 44;
  if (message.figure !== undefined) {
    svg += titlePart(message.title, color, y, p);
    svg += figurePart(message.figure, message.caption ?? "", y + 56, p);
    y += 82;
  } else {
    svg += words(
      0,
      y + 16,
      fitText(message.title, W, 16, 600),
      ` font-size="16" font-weight="600" fill="${p.primary}"`,
    );
    y += 40;
  }
  const lines = message.lines.flatMap((line) => wrapLines(line, W, 12.5));
  svg += linesPart(lines, y, p.secondary);
  y += (lines.length - 1) * 17.5;
  if (message.hint) {
    y += 26;
    svg += words(0, y, fitText(message.hint, W, 12.5, 500), ` font-size="12.5" font-weight="500" fill="${p.primary}"`);
  }
  y += 12;
  if (facts.length) {
    y += 14;
    svg += `<path d="M0 ${y - 0.5}H${W}" stroke="${p.hairline}" stroke-width="1"/>`;
    const listed = factsPart(facts, y, p, appearance);
    svg += listed.svg;
    y += listed.height + 4;
  }
  return { svg: `${svgOpen(y)}${svg}</svg>`, height: y };
}

/** The Scan row's pane: the banner, "Last Scan" with its figure, a line, one bar per bucket, then its facts. */
export function scanPicture(
  summary: ScanSummary,
  appearance: Appearance,
  banner?: Banner,
  facts: Fact[] = [],
): Picture {
  const p = palette(appearance);
  let y = 0;
  let svg = "";
  if (banner) {
    const part = bannerPart(banner, y, p, appearance);
    svg += part.svg;
    y += part.height + 6;
  }
  svg += titlePart("Last Scan", green(appearance), y, p);
  svg += figurePart(summary.figure, summary.caption, y + 56, p);
  const blurb = wrapLines(summary.blurb, W, 12.5);
  svg += linesPart(blurb, y + 82, p.secondary);
  y += 82 + (blurb.length - 1) * 17.5 + 30;
  const largest = Math.max(1, ...summary.bars.map((bar) => bar.bytes));
  // The figure's parts first, then, under a hairline, what goes only when chosen, and the line that says so.
  const above = summary.bars.filter((bar) => bar.counted);
  const below = summary.bars.filter((bar) => !bar.counted);
  const drawBar = (bar: ScanBar) => {
    const figureWidth = textWidth(bar.figure, 13) + 12;
    svg += words(0, y, fitText(bar.title, 120, 13, 500), ` font-size="13" font-weight="500" fill="${p.primary}"`);
    svg += words(
      textWidth(fitText(bar.title, 120, 13, 500), 13, 500) + 8,
      y,
      fitText(bar.note, W - 150 - figureWidth, 12.5),
      ` font-size="12.5" fill="${p.secondary}"`,
    );
    svg += words(
      W,
      y,
      bar.figure,
      ` font-size="13" fill="${p.secondary}" text-anchor="end" style="font-variant-numeric: tabular-nums"`,
    );
    svg += `<rect x="0" y="${y + 8}" width="${W}" height="4" rx="2" fill="${p.unlit}"/>`;
    if (bar.bytes > 0) {
      svg += `<rect x="0" y="${y + 8}" width="${num(Math.max(4, (bar.bytes / largest) * W))}" height="4" rx="2" fill="${bar.color}"/>`;
    }
    y += 40;
  };
  above.forEach(drawBar);
  if (below.length) {
    if (above.length) {
      svg += `<path d="M0 ${num(y - 18.5)}H${W}" stroke="${p.hairline}" stroke-width="1"/>`;
      y += 6;
    }
    below.forEach(drawBar);
    if (summary.apart) {
      const lines = wrapLines(summary.apart, W, 12.5);
      svg += linesPart(lines, y - 10, p.secondary);
      y += (lines.length - 1) * 17.5 + 10;
    }
  }
  y -= 14;
  if (facts.length) {
    y += 22;
    svg += `<path d="M0 ${y - 0.5}H${W}" stroke="${p.hairline}" stroke-width="1"/>`;
    const listed = factsPart(facts, y, p, appearance);
    svg += listed.svg;
    y += listed.height + 4;
  }
  return { svg: `${svgOpen(y)}${svg}</svg>`, height: y };
}

/** A row's mark: ticked, not, done by a run, or Keep's lock. */
export type Mark = "on" | "off" | "done" | "lock";

/** The rows a bucket's pane lists: its key, colour and rows (`Section` has them). */
export type Listed = Pick<Section, "key" | "color" | "rows" | "source">;

/** Each listed row's mark: struck by a run, Keep's lock, else its tick. */
export function marksOf(section: Listed, struck: ReadonlySet<string>): Mark[] {
  return section.rows.map((row) =>
    row.entry.ids.length > 0 && row.entry.ids.every((id) => struck.has(id))
      ? "done"
      : section.key === "keep" && !keepRemovable(row.entry)
        ? "lock"
        : row.ticked
          ? "on"
          : "off",
  );
}

/**
 * The rows' icons: each row's key (`free-disk-icons.ts` `iconKeyOf`: its app, a folder, its file type) and the icons
 * macOS has drawn so far by key, as data URIs. A row whose icon is not drawn yet wears a glyph of the same kind.
 */
export type RowIcons = { keys: ReadonlyMap<string, string>; images: ReadonlyMap<string, string> };
export const NO_ICONS: RowIcons = { keys: new Map(), images: new Map() };

/** The tallest image a pane draws: the head with a two-line banner over `ROWS_PER_PAGE` rows. */
export const PAGE_MOST = 28 + 69 + ROWS_PER_PAGE * ROW_STEP;

/**
 * Every row of a bucket, `ROWS_PER_PAGE` to an image, the first under the pane's head. Each column is one group
 * (marks, icons, names, paths, sizes), so a row costs only its coordinates and its words; an icon is embedded once
 * per image and each row that wears it points at it.
 */
export function rowPages(
  section: Listed,
  marks: Mark[],
  appearance: Appearance,
  icons: RowIcons = NO_ICONS,
  head?: Head,
): Picture[] {
  const pages: Picture[] = [];
  for (let start = 0; start < section.rows.length; start += ROWS_PER_PAGE) {
    pages.push(
      rowPage(
        section,
        section.rows.slice(start, start + ROWS_PER_PAGE).map((row) => row.entry),
        marks.slice(start, start + ROWS_PER_PAGE),
        appearance,
        icons,
        start === 0 ? head : undefined,
      ),
    );
  }
  return pages;
}

/**
 * The most rows the selected bucket's pane draws: 10 pages, 300 rows. Raycast sends the whole view as JSON at each
 * render, so each beat of a look or a run carries this pane: at 3,000 rows (100 pages, 2026-11-23 to round 14) a
 * 1,964-row Optimizable was a 2.7 MB pane, and ⌘R with it listed ended in "Command Out of Memory" (VM walk 6 F1,
 * 12-04). Past it, one line says how many more there are and that Choose Items… (⌘T) lists them all. Bound: at most 10
 * images, each under 50 KB with real icons, so the pane stays under half a megabyte whatever the bucket holds
 * (`test/rescan-heap.test.mts`).
 */
export const ROWS_DRAWN_MOST = 300;

/**
 * How many page images `rowsMarkdown` keeps: every page the selected bucket draws (`ROWS_DRAWN_MOST`, 10), the first
 * page of each other bucket (4), and room for the pages one render changes (the head under a moving bar, a tick), so a
 * render whose rows did not change draws no page but those. Fewer than one render's pages, and each render evicted the
 * pages it was about to draw: at 9,770 rows a beat drew 264 pages again. Bound: 38 images, under 2 MB.
 */
const PAGES_KEPT = ROWS_DRAWN_MOST / ROWS_PER_PAGE + 28;

/** The line under the last row drawn, past `ROWS_DRAWN_MOST`: how many more, and where to see them (draft for Yukun). */
export function moreRowsLine(more: number): string {
  return `${count(more)} more ${more === 1 ? "item" : "items"}. Press ⌘T to see them all.`;
}

/**
 * A bucket's rows as markdown, the first image under the pane's head, a page drawn again only when what it shows
 * changes: `cache` holds each page's image by its head, rows, marks and icons, so a tick in Yours redraws one image of
 * 30 rows, not all 977. `pages` draws only the first few (a bucket not selected opens on its first rows at once);
 * without it, at most `ROWS_DRAWN_MOST` rows, then `moreRowsLine`.
 */
export function rowsMarkdown(
  section: Listed,
  marks: Mark[],
  appearance: Appearance,
  cache: Map<string, string>,
  options: { icons?: RowIcons; head?: Head; pages?: number; after?: string } = {},
  alt = "",
): string {
  const icons = options.icons ?? NO_ICONS;
  const end = Math.min(section.rows.length, (options.pages ?? Infinity) * ROWS_PER_PAGE, ROWS_DRAWN_MOST);
  const keys: string[] = [];
  for (let start = 0; start < end; start += ROWS_PER_PAGE) {
    const rows = section.rows.slice(start, start + ROWS_PER_PAGE);
    const pageMarks = marks.slice(start, start + ROWS_PER_PAGE);
    const head = start === 0 ? options.head : undefined;
    const key = [
      appearance,
      section.key,
      section.color,
      head
        ? `${head.title}·${head.caption}·${head.banner ? `${head.banner.tone}·${head.banner.text}·${head.banner.share ?? ""}·${head.banner.color ?? ""}` : ""}`
        : "",
      pageMarks.join(","),
      rows
        .map((row) => {
          const icon = icons.keys.get(row.entry.id) ?? "";
          return `${row.entry.id}:${row.entry.bytes}:${icon}:${icons.images.has(icon) ? 1 : 0}`;
        })
        .join("|"),
    ].join("|");
    keys.push(key);
  }
  const more = options.pages === undefined && end < section.rows.length ? moreRowsLine(section.rows.length - end) : "";
  // What this pane shows, whole: the same as the last render's, the same markdown, so a beat that changes nothing here
  // builds no pane and sends Raycast an unchanged one (round 15, VM walk 6 F1).
  const shows = [alt, more, options.after ?? "", ...keys].join("\u0000");
  const panes = joinedPanes.get(cache) ?? new Map<string, { shows: string; markdown: string }>();
  joinedPanes.set(cache, panes);
  const pane = section.source ? `${section.key}:${section.source.key}` : section.key;
  const last = panes.get(pane);
  if (last?.shows === shows && keys.every((key) => cache.has(key))) {
    for (const key of keys) {
      const image = cache.get(key)!;
      cache.delete(key);
      cache.set(key, image);
    }
    return last.markdown;
  }
  const images: string[] = [];
  keys.forEach((key, index) => {
    const start = index * ROWS_PER_PAGE;
    let image = cache.get(key);
    if (image === undefined) {
      const page = rowPage(
        section,
        section.rows.slice(start, start + ROWS_PER_PAGE).map((row) => row.entry),
        marks.slice(start, start + ROWS_PER_PAGE),
        appearance,
        icons,
        start === 0 ? options.head : undefined,
      );
      image = markdownImage(page.svg, W, page.height, alt);
    }
    // The most recent last, so the oldest go first.
    cache.delete(key);
    cache.set(key, image);
    images.push(image);
  });
  for (const key of cache.keys()) {
    if (cache.size <= PAGES_KEPT) break;
    cache.delete(key);
  }
  if (more) images.push(more);
  if (options.after) images.push(options.after);
  const markdown = images.join("\n\n");
  panes.delete(pane);
  panes.set(pane, { shows, markdown });
  for (const key of panes.keys()) {
    if (panes.size <= PANES_KEPT) break;
    panes.delete(key);
  }
  return markdown;
}

/** Whole panes kept, the last shown last: a bucket's sources would each hold up to half a megabyte. */
const PANES_KEPT = 5;
/** The last markdown `rowsMarkdown` gave each row of the list, by the page cache it drew with, `PANES_KEPT` of them. */
const joinedPanes = new WeakMap<Map<string, string>, Map<string, { shows: string; markdown: string }>>();

/** The glyph a row wears until macOS has drawn its icon: an app's tile, a folder, or a page. */
function glyph(key: string, x: number, y: number): { kind: "app" | "folder" | "page"; svg: string } {
  if (key.startsWith("bundle:"))
    return { kind: "app", svg: `<rect x="${x + 1.5}" y="${num(y + 1.5)}" width="15" height="15" rx="3.5"/>` };
  if (key === "folder" || key === "")
    return { kind: "folder", svg: `<path d="M${x + 1} ${num(y + 4)}h5.5l1.6 1.8H${x + 17}v9.7H${x + 1}z"/>` };
  return { kind: "page", svg: `<path d="M${x + 4} ${num(y + 1.5)}h7l3.5 3.5v11.5H${x + 4}z"/>` };
}

function rowPage(
  section: Listed,
  entries: Entry[],
  marks: Mark[],
  appearance: Appearance,
  icons: RowIcons,
  head?: Head,
): Picture {
  const p = palette(appearance);
  const done = green(appearance);
  const light = appearance === "light";
  const top = head ? headPart(head, section.color, p, appearance) : { svg: "", height: 0 };
  const off: string[] = [];
  const on: string[] = [];
  const doneBoxes: string[] = [];
  const checks: string[] = [];
  const doneChecks: string[] = [];
  const locks: string[] = [];
  const faces: string[] = [];
  const glyphs = { app: [] as string[], folder: [] as string[], page: [] as string[] };
  const names: string[] = [];
  const faint: string[] = [];
  const paths: string[] = [];
  const sizes: string[] = [];
  const doneSizes: string[] = [];
  const embedded = new Map<string, string>();
  entries.forEach((entry, index) => {
    const y = top.height + index * ROW_STEP;
    const mid = y + ROW_STEP / 2;
    const mark = marks[index] ?? "off";
    const box = `<rect x="0.75" y="${num(mid - 7.25)}" width="14.5" height="14.5" rx="3.5"/>`;
    const tick = `M4.2 ${num(mid + 0.3)}l2.5 2.5 5-5.2`;
    if (mark === "off") off.push(box);
    if (mark === "on") {
      on.push(box);
      checks.push(tick);
    }
    if (mark === "done") {
      doneBoxes.push(box);
      doneChecks.push(tick);
    }
    if (mark === "lock") {
      locks.push(
        `<rect x="3" y="${num(mid - 1.5)}" width="10" height="7.5" rx="1.8"/><path d="M5.4 ${num(mid - 1.5)}v-2a2.6 2.6 0 0 1 5.2 0v2" fill="none"/>`,
      );
    }
    const iconKey = icons.keys.get(entry.id) ?? "";
    const image = icons.images.get(iconKey);
    if (image) {
      let id = embedded.get(iconKey);
      if (!id) {
        id = `i${embedded.size}`;
        embedded.set(iconKey, id);
      }
      faces.push(`<use href="#${id}" x="24" y="${num(mid - 9)}"/>`);
    } else {
      const drawn = glyph(iconKey, 24, mid - 9);
      glyphs[drawn.kind].push(drawn.svg);
    }
    const size = formatCompact(entry.bytes);
    const shown = mark === "done" ? `−${size}` : size;
    const room = W - 50 - textWidth(shown, 13) - 14;
    (mark === "done" ? faint : names).push(words(50, y + 15, fitMiddle(entry.title, room, 13)));
    const why = section.key === "keep" ? entry.item?.blockedReason?.trim() : undefined;
    const where = whyAndWhere(why, entry.path);
    paths.push(words(50, y + 29.5, fitMiddle(where, room, 11)));
    (mark === "done" ? doneSizes : sizes).push(words(W, mid + 4.5, shown));
  });
  const height = top.height + entries.length * ROW_STEP;
  const group = (items: string[], attributes: string) => (items.length ? `<g${attributes}>${items.join("")}</g>` : "");
  const defs = [...embedded]
    .map(([iconKey, id]) => `<image id="${id}" width="18" height="18" href="${icons.images.get(iconKey)}"/>`)
    .join("");
  const svg =
    svgOpen(height) +
    (defs ? `<defs>${defs}</defs>` : "") +
    top.svg +
    group(off, ` fill="none" stroke="${p.faint}" stroke-width="1.3"`) +
    group(on, ` fill="${light ? "#1C1C1E" : "#F2F2F2"}"`) +
    (checks.length
      ? `<path d="${checks.join("")}" fill="none" stroke="${light ? "#FFFFFF" : "#1C1C1E"}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
      : "") +
    group(doneBoxes, ` fill="${done}"`) +
    (doneChecks.length
      ? `<path d="${doneChecks.join("")}" fill="none" stroke="#1C1C1E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
      : "") +
    group(locks, ` fill="${p.tertiary}" stroke="${p.tertiary}" stroke-width="1.3"`) +
    group(glyphs.app, ` fill="${p.unlit}"`) +
    group(glyphs.folder, ` fill="${light ? "#7FB2E5" : "#5A8FC8"}"`) +
    group(glyphs.page, ` fill="none" stroke="${p.tertiary}" stroke-width="1.2"`) +
    faces.join("") +
    group(names, ` font-size="13" fill="${p.primary}"`) +
    group(faint, ` font-size="13" fill="${p.tertiary}"`) +
    group(paths, ` font-size="11" fill="${p.tertiary}"`) +
    group(sizes, ` font-size="13" fill="${p.primary}" text-anchor="end" style="font-variant-numeric: tabular-nums"`) +
    group(doneSizes, ` font-size="13" fill="${done}" text-anchor="end" style="font-variant-numeric: tabular-nums"`) +
    "</svg>";
  return { svg, height };
}
