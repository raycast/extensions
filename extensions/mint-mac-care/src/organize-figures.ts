// Organize a Folder's picture (Yukun approved it on 2026-12-30): how many loose files go into how many folders, each
// folder with its files as dots, and the three ways to sort them. Pure; the rows are Mint's own preview.

import { dots, figure, openSVG, say } from "./mint-dots";
import type { Dot } from "./mint-dots";
import { plural } from "./mint-cli";
import { TEMPLATES } from "./mint-panes";
import type { Folder, RunState, SortResult } from "./mint-panes";
import { PANE_WIDTH, accent, markdownImage, palette, textWidth } from "./mint-visuals";
import type { Appearance } from "./mint-visuals";

const W = PANE_WIDTH;
const NAME_ROOM = 104;
const COUNT_ROOM = 46;
const PITCH = 38;
/** Folders drawn; the rest are one line that says how many, and See Every File lists them. */
export const FOLDERS_DRAWN = 7;
const STEP = 6.5;
const DEEP = 2;
const ACROSS = Math.floor((W - NAME_ROOM - COUNT_ROOM) / STEP);

/** How many files a dot stands for, so the fullest folder fits its line. */
export function filesPerDot(most: number): number {
  for (let power = 1; ; power *= 10)
    for (const step of [1, 2, 5]) if (most / (power * step) <= ACROSS * DEEP) return power * step;
}

/** What the folder does by itself, in Auto Care's own words; else what ↵ does. Nothing while Auto Care is not read. */
function folderLine(care: string, left: number | undefined): string {
  if (left === undefined) return "Looking at where its files go.";
  if (care === "…") return "";
  if (care !== "Off" && care !== "Locked") return `Organized ${care[0].toLowerCase()}${care.slice(1)}.`;
  return left > 0 ? "Nothing moves until you press ↵." : "Every loose file is in its folder.";
}

/** "861 files into 6 folders", then each folder's files, then the ways to sort; struck as each folder's files land. */
export function organizePicture(
  folder: Folder,
  care: string,
  result: SortResult | undefined,
  toSort: number | undefined,
  appearance: Appearance,
  state: RunState = {},
): string {
  const p = palette(appearance);
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const counts = Object.entries(result?.categoryCounts ?? {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const landed = counts.reduce((sum, [category, count]) => sum + (struck.has(category) ? count : 0), 0);
  const left = toSort === undefined ? undefined : Math.max(0, toSort - landed);
  const rows = counts.filter(([category]) => !gone.has(category));
  const shown = rows.slice(0, FOLDERS_DRAWN);
  const each = filesPerDot(Math.max(1, ...counts.map(([, count]) => count)));

  // After a run, while Mint looks again: what it just sorted, not "…" (the walk of 12-31 showed it for 10 s and more).
  const sorted = left === undefined && !state.running ? /^([\d,]+) (.+)$/.exec(state.receipt?.text ?? "") : undefined;
  const lead =
    left === undefined
      ? figure(-2, 47, sorted?.[1] ?? "…", sorted?.[2] ?? "", 56, p)
      : left === 0
        ? { svg: say(0, 44, "Tidy", { size: 40, ink: p.primary, weight: 200 }) }
        : figure(
            -2,
            47,
            left.toLocaleString("en-US"),
            [left === 1 ? "file" : "files", counts.length ? `into ${plural(counts.length, "folder")}` : ""]
              .filter(Boolean)
              .join(" "),
            56,
            p,
          );
  const line = state.running ?? (sorted ? "Checking what is left." : state.receipt?.text) ?? folderLine(care, left);

  let y = 116;
  const lines = shown.map(([category, count]) => {
    const top = y;
    y += PITCH;
    const done = struck.has(category);
    const list = Array.from({ length: Math.max(1, Math.round(count / each)) }, (_, index): Dot => [
      NAME_ROOM + Math.floor(index / DEEP) * STEP + 3,
      top + (index % DEEP) * STEP,
    ]);
    return (
      say(0, top + 8, category, { size: 15, ink: done ? p.tertiary : p.primary, room: NAME_ROOM - 10 }) +
      dots(list, 2.2, done ? accent(appearance) : p.primary, done ? 1 : 0.72) +
      say(W, top + 8, count.toLocaleString("en-US"), { size: 14, ink: p.secondary, anchor: "end" })
    );
  });
  if (rows.length > shown.length) {
    lines.push(say(0, y + 6, `${plural(rows.length - shown.length, "more folder")}`, { size: 14, ink: p.secondary }));
    y += 26;
  }
  if (shown.length && each > 1)
    lines.push(
      say(W, y - 6, `Each dot is ${each.toLocaleString("en-US")} files`, { size: 12, ink: p.tertiary, anchor: "end" }),
    );

  // The three ways to sort: the folder's own lit, ⌘T for the others.
  const ways = Math.max(y + 24, 170);
  let x = 0;
  const templates = TEMPLATES.filter((way) => way.id !== "topics" || way.id === folder.organizeTemplate).map((way) => {
    const on = way.id === (folder.organizeTemplate ?? "media");
    const at = x;
    x += 14 + textWidth(way.title, 14, on ? 600 : 400) + 20;
    return (
      dots([[at + 4, ways - 5]], on ? 3.6 : 2, on ? p.primary : p.tertiary) +
      say(at + 14, ways, way.title, { size: 14, ink: on ? p.primary : p.secondary, weight: on ? 600 : 400 })
    );
  });
  const height = ways + 14;
  const svg =
    openSVG(W, height) +
    lead.svg +
    say(0, 80, line, { size: 15, ink: p.secondary, room: W }) +
    lines.join("") +
    templates.join("") +
    say(W, ways, "⌘T", { size: 13, ink: p.tertiary, anchor: "end" }) +
    "</svg>";
  return markdownImage(
    svg,
    W,
    height,
    left === undefined ? "" : left === 0 ? "Tidy" : `${plural(left, "file")} to sort`,
  );
}
