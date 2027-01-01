// What a Free Disk row can give back, drawn first in its pane, over the files (Yukun approved the pictures on
// 2026-12-30: docs/raycast/2026-12-30-store-selling-points). Optimizable: the files now and optimized, the same dots
// in less room. Safe to clean: a field of dots, the chosen tool lit among all of them. Every figure is what ↵ does:
// the chosen rows. Pure, so the tests measure what the command draws.

import { bannerPart, picturesMarkdown } from "./free-disk-panes";
import type { Banner, LeftRow, PaneAction, Picture } from "./free-disk-panes";
import { planTitle } from "./free-disk-list";
import type { Part, Section } from "./free-disk-list";
import { SPLIT, WHOLE, shortName } from "./free-disk-sources";
import { formatCompact, plural } from "./mint-cli";
import type { Entry } from "./mint-panes";
import { dotInk, dots, figure, openSVG, outline, say, sunflower } from "./mint-dots";
import type { Dot, Ink } from "./mint-dots";
import { PANE_WIDTH, fitText, palette, textWidth } from "./mint-visuals";
import type { Appearance } from "./mint-visuals";

const W = PANE_WIDTH;
/** One dot for a share of the files, the same in both discs. */
const DISC_DOTS = 1_500;
const FIELD_COLUMNS = 40;
const FIELD_ROWS = 6;
/** What a dot of the field can stand for: the smallest that fits the field. */
const UNITS = [1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9, 2e9, 5e9, 1e10, 2e10, 5e10, 1e11];

// ---------------------------------------------------------------------------
// What the files take now: Mint's own measure of each file it offers (`clone-dedupe-scan.json`), else the file's own size
// (`addSizes`).
// ---------------------------------------------------------------------------

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const rows = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const size = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** What each offered file takes on the disk now, by path; for copies, one copy's size by the file that is kept. */
export function parseSizesNow(json: unknown): Map<string, number> {
  const file = record(json);
  const sizes = new Map<string, number>();
  for (const raw of rows(file.compressions)) {
    const row = record(raw);
    const bytes = size(row.allocatedBytes) || size(row.size);
    if (typeof row.path === "string" && bytes) sizes.set(row.path, bytes);
  }
  for (const raw of rows(file.groups)) {
    const group = record(raw);
    if (typeof group.keeper === "string" && size(group.unitBytes)) sizes.set(group.keeper, size(group.unitBytes));
  }
  return sizes;
}

/** What `entries` take now; undefined when too few are known to say. */
export function nowBytes(entries: Entry[], sizes: ReadonlyMap<string, number> | undefined): number | undefined {
  if (!sizes?.size || !entries.length) return undefined;
  let [now, known, all] = [0, 0, 0];
  for (const entry of entries) {
    all += entry.bytes;
    const held = sizes.get(entry.path);
    // A file cannot give back more than it takes: a measure from before it changed is not one.
    if (held === undefined || (entry.kind === "compression" && held < entry.bytes)) continue;
    known += entry.bytes;
    now += entry.kind === "copy" ? held + entry.bytes : held;
  }
  return all > 0 && known >= all * 0.98 ? now * (all / known) : undefined;
}

/** AI conversations Mint can make smaller itself (`ai-archive-offload-summary.json`), apart from Free Disk's files. */
export function parseConversations(json: unknown, now: number): number | undefined {
  const file = record(json);
  const at = typeof file.scannedAt === "string" ? Date.parse(file.scannedAt) : Number.NaN;
  const bytes = size(file.estimatedSaving);
  return now - at < 7 * 86_400_000 && bytes >= 10_000_000 ? bytes : undefined;
}

// ---------------------------------------------------------------------------
// The words.
// ---------------------------------------------------------------------------

const TITLE_CASE: Record<string, string> = {
  "Your files": "Your Files",
  "Other apps": "Other Apps",
  "Temporary files": "Temporary Files",
  "Everything else": "Everything Else",
  "Build output": "Build Output",
};
/** ↵ on a row, with what it gives back: "Get Back 17.2 GB", "Optimize Codex, 4.3 GB", "Clean Xcode, 4.6 GB". */
export function sourceTitleOf(part: Pick<Part, "how" | "bytes">, source?: { title: string }): string {
  const bytes = formatCompact(part.bytes);
  if (!source) return part.how === "optimize" ? `Get Back ${bytes}` : `Clean All Tools, ${bytes}`;
  return `${part.how === "optimize" ? "Optimize" : "Clean"} ${TITLE_CASE[source.title] ?? source.title}, ${bytes}`;
}

/**
 * What a list row beside the pane can hold, title and size together, and with a chip (VM walk 12-03 V-C1: Raycast
 * never shortens a title, it pushes the size past the column's edge).
 */
const ROW_ROOM = 155;
/** A row of a bucket listed by source: "Everything" or the source's name, its size, and a chip once a row is left out. */
export function sourceRow(section: Section, left: LeftRow): LeftRow {
  if (!SPLIT.includes(section.key) || section.state !== "rows") return left;
  const all = section.ticked === section.rows.length;
  const tag = left.tag && left.icon.kind === "dot" && all ? undefined : left.tag;
  const title = section.source?.title ?? WHOLE[section.key] ?? left.title;
  const room = ROW_ROOM - textWidth(left.size, 13) - (tag ? textWidth(tag.text, 13) : 0);
  return { ...left, title: fitText(title, room, 13), tag };
}

/**
 * A row's actions with what each gives back. On a source ⌘↵ opens its parts (its items when it has one part), and Open
 * Mint goes last; the bucket's own row keeps its order.
 */
export function rowActions(
  actions: PaneAction[],
  input: { section: Section; part?: Part; parts: number; conversations?: number },
): PaneAction[] {
  const { section, part } = input;
  if (!SPLIT.includes(section.key) || section.state !== "rows") return actions;
  const named = actions.map((action) =>
    action.kind === "free" && part ? { ...action, title: sourceTitleOf(part, section.source) } : action,
  );
  if (!section.source || !named.some((action) => action.kind === "free" || action.kind === "choose")) return named;
  const first = named[0];
  const second: PaneAction[] = input.parts > 1 ? [{ kind: "parts", title: "Choose Parts…" }] : [];
  const more: PaneAction[] = input.conversations
    ? [{ kind: "conversations", title: `Optimize Conversations, ${formatCompact(input.conversations)}…` }]
    : [];
  const choose = named.slice(1).filter((action) => action.kind === "choose");
  const rest = named.slice(1).filter((action) => action.kind !== "choose" && action.kind !== "openMint");
  return [
    first,
    ...second,
    ...choose,
    ...more,
    ...rest,
    ...named.slice(1).filter((action) => action.kind === "openMint"),
  ];
}

/** ↵ on a part's section: the same words as in the list, or the Trash's for what is the person's own. */
export function partsRunTitle(part: Part, source?: { title: string }): string {
  return part.how === "trash" ? planTitle([part]) : sourceTitleOf(part, source);
}

/** "DerivedData, iOS 27 Simulator and 17 more", as much of it as fits. */
export function whatItIs(entries: Entry[], room: number, fontSize: number): string {
  const names = [...new Set(entries.map((entry) => shortName(entry.title)).filter(Boolean))];
  for (let shown = Math.min(3, names.length); shown > 0; shown -= 1) {
    const more = entries.length - shown;
    const line = names.slice(0, shown).join(", ") + (more > 0 ? ` and ${more.toLocaleString("en-US")} more` : "");
    if (shown === 1 || textWidth(line, fontSize) <= room) return line;
  }
  return plural(entries.length, "item");
}

// ---------------------------------------------------------------------------
// The pictures.
// ---------------------------------------------------------------------------

export type FigureInput = {
  /** The bucket, or one source of it. */
  section: Section;
  /** The bucket a source is part of. */
  bucket: Section;
  appearance: Appearance;
  /** Optimizable: what the chosen files take now (`nowBytes`). */
  now?: number;
  /** AI conversations Mint makes smaller in a step of their own. */
  conversations?: number;
  banner?: Banner;
};

/** The rows ↵ acts on, or all of them while none is chosen. */
export function figureRows(section: Section): Entry[] {
  const chosen = section.rows.filter((row) => row.ticked);
  return (chosen.length ? chosen : section.rows).map((row) => row.entry);
}

/** The picture over a row's files. */
export function figurePicture(input: FigureInput): Picture {
  const { section, appearance } = input;
  const p = palette(appearance);
  const banner = input.banner ? bannerPart(input.banner, 0, p, appearance) : { svg: "", height: 0 };
  const entries = figureRows(section);
  const back = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  const drawn =
    section.key === "optimizable"
      ? section.source
        ? sourceDisc(input, entries, back, p)
        : twoDiscs(input, entries, back, p)
      : toolField(input, entries, back, p);
  const height = banner.height + drawn.height;
  const body = banner.height ? `<g transform="translate(0 ${banner.height})">${drawn.svg}</g>` : drawn.svg;
  return { svg: `${openSVG(W, height)}${banner.svg}${body}</svg>`, height };
}

/** The pictures drawn last, by row and by what they show: a beat that changes nothing in one draws none again. */
export type FigureCache = Map<string, { shows: string; markdown: string }>;
/** Rows of the list with a picture: both buckets, their sources and room for the ones a new Scan names. */
const FIGURES_KEPT = 24;

/** `figurePicture` as Raycast markdown, drawn again only when what it shows changed. */
export function figureMarkdown(cache: FigureCache, id: string, input: FigureInput): string {
  const { section, bucket, banner } = input;
  const shows = JSON.stringify([
    input.appearance,
    section.rows.length,
    section.ticked,
    section.bytes,
    section.tickedBytes,
    section.rows[0]?.entry.path,
    bucket.bytes,
    input.now,
    input.conversations,
    banner,
  ]);
  const last = cache.get(id);
  if (last?.shows === shows) return last.markdown;
  const markdown = picturesMarkdown([figurePicture(input)], section.title);
  cache.delete(id);
  cache.set(id, { shows, markdown });
  for (const key of cache.keys()) {
    if (cache.size <= FIGURES_KEPT) break;
    cache.delete(key);
  }
  return markdown;
}

/** The figure, what it is of, and one line under it. */
function lead(back: number, of: string | undefined, line: string, p: Ink): string {
  const value = figure(-2, 46, formatCompact(back), "can come back", 58, p);
  const room = W - value.end - 14;
  return (
    value.svg +
    (of && textWidth(of, 13) <= room ? say(W, 46, of, { size: 13, ink: p.tertiary, anchor: "end" }) : "") +
    say(0, 76, line, { size: 14.5, ink: p.secondary, room: W })
  );
}

function twoDiscs(input: FigureInput, entries: Entry[], back: number, p: Ink): Picture {
  const green = dotInk(input.section.color, input.appearance);
  const now = input.now;
  const top = lead(back, now ? `of ${formatCompact(now)}` : undefined, "Same place, same name, same contents.", p);
  const R = 96;
  const y = 104 + R;
  const caption = y + R + 26;
  if (!now) {
    const words = `${plural(entries.length, "file")}, each where it is now`;
    return {
      svg:
        top +
        dots(sunflower(DISC_DOTS, W / 2, y, R), 1.3, green) +
        say(W / 2, caption, words, { size: 14, ink: p.primary, anchor: "middle", weight: 500 }),
      height: caption + 14,
    };
  }
  const after = Math.max(0, now - back);
  const share = Math.sqrt(after / now);
  const [a, b] = [R + 1, W - R - 1];
  return {
    svg:
      top +
      dots(sunflower(DISC_DOTS, a, y, R), 1.25, p.primary, 0.42) +
      dots(outline(64, b, y, R), 1, p.primary, 0.42) +
      dots(sunflower(DISC_DOTS, b, y, R * share), Math.max(0.7, 1.35 * share), green) +
      say(a, caption, `Now, ${formatCompact(now)}`, { size: 14.5, ink: p.secondary, anchor: "middle" }) +
      say(b, caption, `Optimized, ${formatCompact(after)}`, {
        size: 14.5,
        ink: p.primary,
        anchor: "middle",
        weight: 500,
      }),
    height: caption + 14,
  };
}

/** One source: its files as one disc, what comes back lit, and beside it how it comes back. */
function sourceDisc(input: FigureInput, entries: Entry[], back: number, p: Ink): Picture {
  const green = dotInk(input.section.color, input.appearance);
  const now = input.now;
  const agent = input.section.source?.key.startsWith("agent:");
  const line = agent ? "Nothing is deleted. It opens as before." : "Nothing is deleted. Every file opens as before.";
  const R = 84;
  const y = 104 + R;
  const x = 2 * R + 30;
  const all = sunflower(DISC_DOTS, R + 1, y, R);
  const lit = now ? Math.min(DISC_DOTS, Math.max(1, Math.round((back / now) * DISC_DOTS))) : DISC_DOTS;
  const byKind = (kind: Entry["kind"]) =>
    entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.bytes, 0);
  const parts = (
    [
      [byKind("compression"), "Transparent compression", "The same files, stored smaller"],
      [byKind("copy"), "Identical copies", "Stored once, every copy stays"],
      // A step of its own, over what the figure above counts: said with a plus, or it reads as part of the sum.
      [input.conversations ?? 0, "Mint's own algorithms", "On top, in AI Conversations"],
    ] as Array<[number, string, string]>
  ).filter(([bytes]) => bytes > 0);
  const step = parts.length > 2 ? 62 : 84;
  const first = y - ((parts.length - 1) * step) / 2 - 14;
  const lines = parts.map(([bytes, what, how], index) => {
    const at = first + index * step;
    return (
      say(x, at, `${index === parts.length - 1 && input.conversations ? "+" : ""}${formatCompact(bytes)}`, {
        size: 21,
        ink: p.primary,
        weight: 300,
      }) +
      say(x, at + 20, what, { size: 14, ink: p.primary, weight: 500, room: W - x }) +
      say(x, at + 38, how, { size: 12.5, ink: p.secondary, room: W - x })
    );
  });
  const files = `${plural(entries.length, "file")}${now ? `, ${formatCompact(now)} now` : ""}`;
  return {
    svg:
      lead(back, now ? `of ${formatCompact(now)}` : undefined, line, p) +
      dots(all.slice(0, DISC_DOTS - lit), 1.4, p.primary, 0.34) +
      dots(all.slice(DISC_DOTS - lit), 1.4, green) +
      lines.join("") +
      say(R + 1, y + R + 26, files, { size: 13, ink: p.secondary, anchor: "middle" }),
    height: y + R + 40,
  };
}

/** What a dot stands for so `total` fits the field, and the dots of `bytes`: at least one, never more than fit. */
export function fieldUnit(total: number): number {
  return UNITS.find((unit) => total / unit <= FIELD_COLUMNS * FIELD_ROWS) ?? UNITS[UNITS.length - 1];
}

/** Safe to clean: every tool's files as one field, the chosen one's dots lit, and what happens to them. */
function toolField(input: FigureInput, entries: Entry[], back: number, p: Ink): Picture {
  const { section, bucket } = input;
  const blue = dotInk(section.color, input.appearance);
  const total = Math.max(back, bucket.bytes);
  const unit = fieldUnit(total);
  const count = Math.max(1, Math.round(total / unit));
  // Fewer dots stand further apart, so the field is as wide as the words under it.
  const step = Math.min(14, W / Math.ceil(count / FIELD_ROWS));
  const lit = Math.min(count, Math.max(1, Math.round(back / unit)));
  const field = Array.from({ length: count }, (_, index): Dot => [
    step * (Math.floor(index / FIELD_ROWS) + 0.5),
    104 + step * (index % FIELD_ROWS),
  ]);
  const under = 104 + step * FIELD_ROWS + 6;
  const fact = (y: number, what: string, says: string) =>
    say(0, y, what, { size: 12.5, ink: p.tertiary }) + say(0, y + 20, says, { size: 14.5, ink: p.primary, room: W });
  const of = back < total * 0.995 ? `of ${formatCompact(total)}` : undefined;
  const yours = section.key !== "safeToClean";
  return {
    svg:
      lead(back, of, yours ? "Yours to decide." : "Your own files stay.", p) +
      dots(field.slice(0, lit), step * 0.33, blue) +
      dots(field.slice(lit), step * 0.33, blue, 0.26) +
      say(W, under, `Each dot is ${formatCompact(unit).replace(".0", "")}`, {
        size: 11.5,
        ink: p.tertiary,
        anchor: "end",
      }) +
      fact(under + 24, "What it is", whatItIs(entries, W, 14.5)) +
      (yours
        ? fact(under + 74, "How it goes", "To the Trash, so you can put it back.")
        : fact(under + 74, "What happens", "Apps make again what they need. The first time is slower.") +
          fact(under + 124, "How it goes", "Deleted, not moved to the Trash. Mint asks first.")),
    height: under + (yours ? 104 : 154),
  };
}
