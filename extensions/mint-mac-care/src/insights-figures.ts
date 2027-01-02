// Mint Insights' pictures, each beside the row it belongs to, in Mint's dot language (`mint-dots.ts`): the figure says
// what there is, the line under it what can be done, the dots show it and add up to the words. Pure.

import { dotInk, dots, figure, openSVG, say, splitFigure, sunflower, thinWidth } from "./mint-dots";
import type { Dot, Ink } from "./mint-dots";
import { hourName } from "./insights-model";
import type { CareDay, IdleApp, MemoryDay, MemoryNow, Way, Week } from "./insights-model";
import { formatCompact, plural } from "./mint-cli";
import { PILE_COLORS } from "./mint-model";
import { PANE_WIDTH, markdownImage, palette, textWidth } from "./mint-visuals";
import type { Appearance } from "./mint-visuals";
import { scannedAgo } from "./recent-answer";

const W = PANE_WIDTH;
const WAY_COLOR: Record<Way, string> = { smaller: "#3DDC84", again: "#62A3FF", yours: "#F5BD45" };

/** A figure with its words, or one thin word where there is no amount; then up to two lines. */
function top(p: Ink, lead: { value: string; words?: string }, lines: Array<string | undefined>): string {
  const drawn = /^\d/.test(lead.value)
    ? figure(-2, 47, lead.value, lead.words ?? "", 56, p).svg
    : say(0, 44, lead.value, { size: 40, ink: p.primary, weight: 200 });
  return (
    drawn +
    lines
      .filter((line): line is string => Boolean(line))
      .map((line, index) => say(0, 80 + index * 21, line, { size: 15, ink: p.secondary, room: W }))
      .join("")
  );
}
const pane = (height: number, body: string, alt: string) =>
  markdownImage(`${openSVG(W, height)}${body}</svg>`, W, height, alt);

/** The smallest round amount a dot may stand for with no more than `most` of them for `bytes`. */
export function dotAmount(bytes: number, most: number): number {
  for (let power = 1e5; ; power *= 10)
    for (const step of [1, 2, 5]) if (Math.round(bytes / (power * step)) <= most) return power * step;
}
/** "5 MB", "100 MB", "1 GB": a round amount as it is said. */
export const amountName = (bytes: number) => (bytes >= 1e9 ? `${bytes / 1e9} GB` : `${bytes / 1e6} MB`);

// ---------------------------------------------------------------------------
// By itself.
// ---------------------------------------------------------------------------

const DIAL = { cx: 116, cy: 226, inner: 50, wide: 6, step: 3.5, rows: 18 };
const WAY_WORDS: Record<Way, [string, string]> = {
  smaller: ["Optimized", "Nothing deleted"],
  again: ["Cleaned", "Apps make it again"],
  yours: ["Yours", "By the rule you set"],
};
/** What Auto Care does in one group, on that group's own row. */
const WAY_DOES: Record<Way, string> = {
  smaller: "Files take less space. Nothing is deleted.",
  again: "Deletes only what your apps make again.",
  yours: "Takes only the types you chose.",
};

export type ByItselfInput = {
  care: CareDay;
  /** What one group can give back now; no `bytes` while it is read (`reading`), or when Mint did not say. */
  ready?: {
    way: "smaller" | "again";
    bytes?: number;
    at?: number;
    reading?: boolean;
    /** What ↵ just gave back here; `bytes` is then what is left. */
    back?: number;
  };
  /** One group's row: its own runs (`care`), and whether Auto Care does it; undefined while Mint has not said. */
  group?: { way: Way; on?: boolean };
  appearance: Appearance;
  now: number;
};

/** One day as a dial, midnight at the top: an hour is a ray, a dot is a round amount that came back in it. */
export function byItselfPicture(input: ByItselfInput): string {
  const { care, ready, group, appearance, now } = input;
  const p = palette(appearance);
  const { cx, cy, inner, wide, step, rows } = DIAL;
  const amount = Math.max(dotAmount(care.bytes, 620), dotAmount(care.most?.bytes ?? 0, wide * rows));
  const lists: Record<Way, Dot[]> = { smaller: [], again: [], yours: [] };
  const faint: Dot[] = [];
  care.hours.forEach((hour, h) => {
    const middle = (h / 24) * Math.PI * 2 - Math.PI / 2;
    const at = (k: number): Dot => {
      const from = inner + Math.floor(k / wide) * step;
      const turn = middle + (((k % wide) - (wide - 1) / 2) / wide) * (Math.PI / 12) * 0.88;
      return [cx + from * Math.cos(turn), cy + from * Math.sin(turn)];
    };
    let k = 0;
    for (const way of ["smaller", "again", "yours"] as const)
      for (let left = Math.round(hour[way] / amount); left > 0 && k < wide * rows; left -= 1) lists[way].push(at(k++));
    // An hour with nothing keeps its place on the clock.
    if (!k) for (let place = 0; place < wide; place += 1) faint.push(at(place));
  });

  const back = care.bytes > 0 ? formatCompact(care.bytes) : undefined;
  const span = care.days === 1 ? "in the last 24 hours" : "in the last 7 days";
  const scanned = ready?.at ? `Scanned ${scannedAgo(ready.at, now)}.` : "";
  const cameBack = back ? `${back} came back by itself ${span}.` : undefined;
  // A row that gets space back leads with how much its ↵ is about; a group's row with what it did by itself.
  const lead = group
    ? back
      ? { value: back, words: "came back by itself" }
      : { value: group.on === undefined ? "…" : group.on ? "On" : "Off" }
    : ready?.back && !ready.bytes
      ? { value: formatCompact(ready.back), words: "back" }
      : ready?.bytes
        ? { value: formatCompact(ready.bytes), words: ready.way === "smaller" ? "ready to come back" : "safe to clean" }
        : { value: ready?.bytes === 0 ? "All back" : ready?.reading ? "…" : "—" };
  const lines = group
    ? [
        WAY_DOES[group.way],
        group.on === undefined
          ? undefined
          : group.on
            ? "It runs whenever your Mac is idle and plugged in."
            : "↵ turns Auto Care on for it.",
      ]
    : ready?.way === "again"
      ? [WAY_DOES.again, `${scanned} ↵ opens the list first.`.trim()]
      : ready?.back
        ? [
            ready.bytes ? `${formatCompact(ready.back)} is back. Nothing was deleted.` : "Nothing was deleted.",
            cameBack,
          ]
        : ready?.bytes === undefined && !ready?.reading
          ? ["Nothing is deleted. ↵ looks first.", cameBack]
          : [`Nothing is deleted. ${scanned}`.trim(), cameBack];

  // What came back by itself, each way: the dial's colours.
  const amounts = (["smaller", "again", "yours"] as const)
    .filter((way) => care.totals[way] > 0)
    .map((way) => ({ bytes: care.totals[way], words: WAY_WORDS[way], ink: dotInk(WAY_COLOR[way], appearance) }));
  const pitch = 66;
  const first = cy - ((amounts.length - 1) * pitch) / 2 - 6;
  const list = amounts
    .map(({ bytes, words, ink }, index) => {
      const y = first + index * pitch;
      return (
        dots([[272, y - 7]], 4, ink) +
        say(286, y, formatCompact(bytes), { size: 20, ink: p.primary }) +
        say(286, y + 18, ready?.way === "again" ? `${words[0]} by itself` : words[0], {
          size: 14,
          ink: p.primary,
          weight: 600,
          room: W - 286,
        }) +
        say(286, y + 34, words[1], { size: 12, ink: p.secondary, room: W - 286 })
      );
    })
    .join("");
  const middle = { anchor: "middle" } as const;
  const most = care.most;
  const [value, unit] = splitFigure(back ?? "0 GB");
  const dial =
    say(cx, cy - 32, "Midnight", { size: 11, ink: p.tertiary, ...middle }) +
    say(cx, cy + 40, "Noon", { size: 11, ink: p.tertiary, ...middle }) +
    `<text x="${cx}" y="${cy + 7}" text-anchor="middle" font-size="32" font-weight="200" letter-spacing="-1" fill="${p.primary}">${value}</text>` +
    say(cx, cy + 22, unit, { size: 12, ink: p.secondary, ...middle }) +
    dots(faint, 1, p.faint) +
    (["smaller", "again", "yours"] as const)
      .map((way) => dots(lists[way], 1.3, dotInk(WAY_COLOR[way], appearance)))
      .join("");
  // Short enough to end before Raycast's action bar, which covers this height from x 187 on (the walk of 12-31); with
  // nothing to name, the words stand where the amounts would.
  const under = most
    ? say(0, 354, `Most at ${hourName(most.hour)}, ${formatCompact(most.bytes)}`, { size: 13, ink: p.secondary })
    : say(286, cy - 4, "Nothing by itself", { size: 14, ink: p.primary, weight: 600, room: W - 286 }) +
      say(286, cy + 13, span, { size: 12, ink: p.secondary, room: W - 286 });
  return pane(
    362,
    top(p, lead, lines) + dial + list + under,
    ["words" in lead ? `${lead.value} ${lead.words}` : lead.value, group ? "" : back && `${back} came back by itself`]
      .filter(Boolean)
      .join(", "),
  );
}

// ---------------------------------------------------------------------------
// This week.
// ---------------------------------------------------------------------------

const LINE = { across: 19, radius: 9, pitch: 21.8 };

/** Amounts as circles in lines of their own: the smallest round amount that keeps each to two lines. */
export function circleCounts(amounts: number[]): { unit: number; counts: number[] } {
  const most = Math.max(...amounts);
  for (let power = 1e6; ; power *= 10)
    for (const step of [1, 2, 5]) {
      const unit = power * step;
      if (Math.round(most / unit) <= LINE.across * 2)
        return { unit, counts: amounts.map((bytes) => (bytes > 0 ? Math.max(1, Math.round(bytes / unit)) : 0)) };
    }
}

/** What one AI tool added this week, beside what can come back from it and what the other tools added. */
export function weekPicture(week: Week, appearance: Appearance): string {
  const p = palette(appearance);
  const { across, radius, pitch } = LINE;
  const { ready } = week;
  const groups = [
    ...(ready
      ? [
          {
            bytes: ready.bytes,
            ink: dotInk(WAY_COLOR[ready.way], appearance),
            opacity: 1,
            title: "Can come back",
            words: ready.way === "smaller" ? "nothing deleted" : "apps make it again",
          },
        ]
      : []),
    { bytes: week.added, ink: p.primary, opacity: 0.8, title: "Added this week", words: "" },
    ...(week.others > 0
      ? [{ bytes: week.others, ink: p.primary, opacity: 0.3, title: "Other AI tools", words: "this week" }]
      : []),
  ];
  const { unit, counts } = circleCounts(groups.map((group) => group.bytes));
  let y = 122;
  const drawn = groups
    .map((group, index) => {
      const from = y;
      y += 18 + Math.ceil(counts[index] / across) * pitch + 20;
      const list = Array.from({ length: counts[index] }, (_, k) =>
        sunflower(20, radius + 1 + pitch * (k % across), from + 22 + pitch * Math.floor(k / across), radius),
      ).flat();
      const title = say(0, from, group.title, { size: 14, ink: p.primary, weight: 600 });
      return (
        title +
        say(textWidth(group.title, 14, 600) + 8, from, group.words, { size: 14, ink: p.secondary }) +
        say(W, from, formatCompact(group.bytes), { size: 14, ink: p.primary, anchor: "end" }) +
        dots(list, 1.25, group.ink, group.opacity)
      );
    })
    .join("");
  const added = formatCompact(week.added);
  return pane(
    y + 4,
    top(p, { value: added, words: "added this week" }, [
      ready
        ? `${formatCompact(ready.bytes)} can come back from ${week.title}.`
        : `Nothing to get back from ${week.title} right now.`,
    ]) +
      drawn +
      say(0, y - 4, `Each circle is ${amountName(unit)}`, { size: 12, ink: p.tertiary }),
    `${week.title} added ${added} this week`,
  );
}

// ---------------------------------------------------------------------------
// Memory.
// ---------------------------------------------------------------------------

/** Dots in a full column: the whole of the Mac's memory. */
const LEVELS = 32;
/** Dots in the field that is the whole of the Mac's memory, on one app's row. */
const FIELD = { across: 40, down: 18 };

export type MemoryInput = {
  days: MemoryDay[];
  memory?: MemoryNow;
  /** Mint speaks up before an app takes it all (`guardWatches`). */
  watches: boolean;
  appearance: Appearance;
};

const shortDay = (day: number) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const ofAll = (memory: MemoryNow) => `of ${formatCompact(memory.total).replace(".0 ", " ")} in use`;
const inUse = (memory: MemoryNow) => `${formatCompact(memory.used)} ${ofAll(memory)}`;

/** A column a day up to its highest reading, and now beside them, the idle apps' share of it lit. */
export function memoryPicture(input: MemoryInput): string {
  const { days, memory, watches, appearance } = input;
  const p = palette(appearance);
  const step = 5.7;
  const base = 314;
  const level = (share: number) => Math.round(Math.min(1, share) * LEVELS);
  const y = (k: number) => base - k * step;
  const ceiling = y(LEVELS);
  const nowWide = 9;
  const nowAt = W - nowWide * step;
  // The days fill the pane up to "now", each as wide as there is room for.
  const until = nowAt - 26;
  const lane = Math.min(24, until / Math.max(1, days.length));
  const dayWide = lane >= 21 ? 2 : 1;
  const xOf = (index: number) => until - (days.length - index) * lane + step / 2;
  const highest = days.reduce<MemoryDay | undefined>(
    (most, day) => (!most || day.share > most.share ? day : most),
    undefined,
  );
  const past: Dot[] = [];
  const peak: Dot[] = [];
  days.forEach((day, index) => {
    for (let k = 0; k < level(day.share); k += 1)
      for (let place = 0; place < dayWide; place += 1)
        (day === highest ? peak : past).push([xOf(index) + place * step, y(k)]);
  });
  const rest: Dot[] = [];
  const idle: Dot[] = [];
  if (memory) {
    const full = level(memory.used / memory.total) * nowWide;
    const lit = Math.min(full, Math.round((memory.idle.bytes / memory.total) * LEVELS * nowWide));
    for (let k = 0; k < full; k += 1)
      (k >= full - lit ? idle : rest).push([nowAt + (k % nowWide) * step + step / 2, y(Math.floor(k / nowWide))]);
  }
  // The highest day's words stay on the pane and clear of "Now".
  const said = highest ? `${shortDay(highest.day)}, ${Math.round(highest.share * 100)}%` : "";
  const wide = textWidth(said, 13);
  const centred = highest ? xOf(days.indexOf(highest)) + ((dayWide - 1) * step) / 2 - wide / 2 : 0;
  const saidAt = Math.max(0, Math.min(nowAt - 20 - wide, centred));
  const line = Array.from({ length: Math.floor(W / 9) + 1 }, (_, index): Dot => [index * 9 + 2, ceiling - 4]);
  const idleBytes = memory?.idle.bytes ?? 0;
  const held = memory && idleBytes >= 5e7;
  const lead = !memory
    ? highest
      ? { value: `${Math.round(highest.share * 100)}%`, words: "in use at its highest" }
      : { value: "…" }
    : held
      ? { value: formatCompact(idleBytes), words: `held by ${plural(memory.idle.apps.length, "idle app")}` }
      : { value: formatCompact(memory.used), words: ofAll(memory) };
  return pane(
    346,
    top(p, lead, [
      held ? `${inUse(memory)}.` : undefined,
      watches ? "Mint speaks up before an app takes it all." : undefined,
    ]) +
      dots(line, 0.9, p.tertiary) +
      say(W, ceiling - 11, "No memory left", { size: 12, ink: p.secondary, anchor: "end" }) +
      dots(past, 1.75, p.primary, 0.32) +
      dots(peak, 1.75, p.primary, 0.85) +
      (highest ? say(saidAt, base + 21, said, { size: 13, ink: p.primary }) : "") +
      dots(rest, 1.95, p.primary, 0.5) +
      dots(idle, 1.95, dotInk(PILE_COLORS.idle, appearance)) +
      (memory ? say(W, base + 21, "Now", { size: 13, ink: p.primary, anchor: "end" }) : ""),
    [lead.value, "words" in lead ? lead.words : ""].filter(Boolean).join(" "),
  );
}

/** One idle app in the whole of the Mac's memory: its share lit, the other idle apps' beside it, then what is in use. */
export function idleAppPicture(app: IdleApp, memory: MemoryNow, appearance: Appearance): string {
  const p = palette(appearance);
  const { across, down } = FIELD;
  const places = across * down;
  const amount = memory.total / places;
  const pitch = W / across;
  const share = (bytes: number) => Math.round(bytes / amount);
  const own = Math.max(1, share(app.bytes));
  const idle = Math.max(own, share(memory.idle.bytes));
  const used = Math.max(idle, Math.min(places, share(memory.used)));
  const lists: Dot[][] = [[], [], [], []];
  for (let k = 0; k < places; k += 1)
    lists[k < own ? 0 : k < idle ? 1 : k < used ? 2 : 3].push([
      pitch / 2 + (k % across) * pitch,
      128 + Math.floor(k / across) * pitch,
    ]);
  const amber = dotInk(PILE_COLORS.idle, appearance);
  const height = 128 + down * pitch;
  let x = 0;
  const legend = [
    { words: app.name, ink: amber, opacity: 1 },
    ...(idle > own ? [{ words: "Other idle apps", ink: amber, opacity: 0.4 }] : []),
    { words: "In use", ink: p.primary, opacity: 0.4 },
  ]
    .map(({ words, ink, opacity }) => {
      const at = x;
      const room = Math.min(190, textWidth(words, 13));
      x += 12 + room + 20;
      return (
        dots([[at + 4, height + 16]], 3.4, ink, opacity) +
        say(at + 13, height + 20, words, { size: 13, ink: p.secondary, room })
      );
    })
    .join("");
  const bytes = formatCompact(app.bytes);
  const room = W - thinWidth(splitFigure(bytes)[0], 56) - 40;
  return pane(
    height + 30,
    top(p, { value: bytes, words: fitWords(`held by ${app.name}`, room) }, [`Idle. ${inUse(memory)}.`]) +
      dots(lists[3], 1.1, p.primary, 0.16) +
      dots(lists[2], 2.6, p.primary, 0.4) +
      dots(lists[1], 2.6, amber, 0.4) +
      dots(lists[0], 2.6, amber) +
      legend,
    `${bytes} held by ${app.name}`,
  );
}
/** A long app name gives way to "held": the row beside it carries the name whole. */
const fitWords = (words: string, room: number) => (textWidth(words, 18) + 30 <= room ? words : "held");
