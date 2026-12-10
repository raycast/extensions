// What a run shows in Fabric History and the Fabric Runs menu: its title (the answer's lead), its day
// heading and 24-hour time, where it ran, and the words search finds it by. Pure, so both views stay thin
// maps onto Raycast and can't disagree.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { effectiveModel, type RunSpec } from "./argv";
import type { RunRecord } from "./background";
import { isRaycastAI, RAYCAST_AI } from "./models";
import { modelLabel } from "./workflow";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Today", "Yesterday", or the date ("Dec 1"), for the section a run's start falls in (ISC-135). */
export function dayHeading(iso: string, now = new Date()): string {
  const day = startOfDay(new Date(iso));
  const today = startOfDay(now);
  if (day === today) return "Today";
  // The calendar day before, not 24 hours back: a day is 23 or 25 hours long across a DST change (ISC-140).
  if (day === startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return "Yesterday";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Whether a run was watched in Raycast; absent `kind` means it ran in the background. */
export const isForeground = (r: Pick<RunRecord, "kind">) => r.kind === "foreground";

/** Where a run ran, as History's Ran row says it ("In Raycast") and the menu's tooltip ("Ran in Raycast"). */
export const whereRan = (r: Pick<RunRecord, "kind">) => (isForeground(r) ? "In Raycast" : "In the background");
export const ranWhere = (r: Pick<RunRecord, "kind">) => (isForeground(r) ? "Ran in Raycast" : "Ran in the background");

/**
 * The model a run used, as the Result, History's Model row and the menu's tooltip all say it (ISC-142.1, 142.7):
 * the run's model, else "fabric's default"; a chain whose steps pin other models names each step's.
 */
export function modelUsed(spec: Pick<RunSpec, "model" | "vendor" | "profile" | "workflow">): string {
  const { model, vendor } = effectiveModel(spec as RunSpec);
  const run = isRaycastAI({ vendor }) ? RAYCAST_AI.model : model ? modelLabel(model, vendor) : "fabric's default";
  const steps = spec.workflow?.steps ?? [];
  const each = steps.map((s) => (s.model ? modelLabel(s.model, s.vendor) : run));
  if (new Set(each).size <= 1) return each[0] ?? run;
  return steps.map((s, i) => `${s.pattern}: ${each[i]}`).join(" · ");
}

const ITEM = /^(\s*)(\d+)\.(\s)/;
/** A fence opener or closer: its run of backticks or tildes, and what follows it. */
const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const indentOf = (line: string) => /^\s*/.exec(line)![0].length;

/**
 * An answer's numbered lists as written (ISC-142.6). Markdown renumbers an ordered list up from its first number,
 * so a countdown "5. … 1." shows as 5–9 in Raycast; a list that isn't 1, 2, 3… in order has its markers escaped
 * ("5\\. ") so each line shows its own number, each on its own paragraph so escaped lines can't run together.
 * Each indent level is its own list, so a nested list in order is left alone (ISC-142.9); lines inside code
 * fences are never touched (a fence closes only on a bare run of its own character at least as long, as CommonMark
 * says). A line numbered past 1 straight after prose is a wrapped sentence ("2024. Then…"), not a list. When an
 * escaped item has deeper lines, they come in to under four columns, since without the list around them four
 * spaces would make them code. Lists numbered in order, and everything else, are left alone.
 */
export function keepListNumbers(md: string): string {
  const lines = md.split("\n");
  // Lines inside a fence (the fence lines included) are code: never a list item.
  const code: boolean[] = [];
  let open: string | undefined;
  for (const line of lines) {
    const m = FENCE.exec(line);
    if (open) {
      code.push(true);
      if (m && m[1][0] === open[0] && m[1].length >= open.length && !m[2].trim()) open = undefined;
    } else if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
      code.push(true);
      open = m[1];
    } else code.push(false);
  }
  const isItem = (k: number) => !code[k] && ITEM.test(lines[k]);
  const seen = new Set<number>();
  const escaped = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (!isItem(i) || seen.has(i)) continue;
    // One list: the items at this indent, with blank lines and deeper lines (continuations, nested lists) between.
    const indent = indentOf(lines[i]);
    const items: number[] = [];
    for (let j = i; j < lines.length; j++) {
      if (!lines[j].trim()) continue;
      const d = indentOf(lines[j]);
      if (d > indent) continue;
      if (d === indent && isItem(j)) items.push(j);
      else break;
    }
    for (const k of items) seen.add(k);
    const nums = items.map((k) => Number(ITEM.exec(lines[k])![2]));
    const prev = lines[i - 1];
    if (items.length === 1 && nums[0] !== 1 && prev?.trim() && !code[i - 1] && !ITEM.test(prev)) continue;
    if (nums.some((n, k) => n !== nums[0] + k) || nums[0] !== 1) for (const k of items) escaped.add(k);
  }
  // A deeper line under an escaped item loses the list that held it, so the block comes in until its shallowest
  // line sits under four columns; every line moves by the same amount, so code and nesting keep their shape.
  const shift = new Map<number, number>();
  for (const k of escaped) {
    const at = indentOf(lines[k]);
    const block: number[] = [];
    for (let j = k + 1; j < lines.length; j++) {
      if (!lines[j].trim()) continue;
      if (indentOf(lines[j]) <= at) break;
      if (!shift.has(j)) block.push(j);
    }
    if (!block.length) continue;
    const least = Math.min(...block.map((j) => indentOf(lines[j])));
    const by = least - (at + Math.min(least - at, 3));
    for (const j of block) shift.set(j, indentOf(lines[j]) - by);
  }
  const out: string[] = [];
  lines.forEach((raw, k) => {
    const line = shift.has(k) ? " ".repeat(shift.get(k)!) + raw.trimStart() : raw;
    if (!escaped.has(k)) return out.push(line);
    // An escaped line is plain text, which would join the line above it; a blank line keeps it on its own.
    if (out.length && out[out.length - 1].trim()) out.push("");
    out.push(line.replace(ITEM, "$1$2\\.$3"));
  });
  return out.join("\n");
}

/** A run's title in both views: its answer's lead, else its pattern (ISC-137.2). */
export const runTitle = (r: Pick<RunRecord, "pattern">, answer: string | undefined) => answerLead(answer) ?? r.pattern;

/**
 * Where a run's answer can be read (ISC-131.2, 136.4): its saved file while that still exists, else the
 * copy in its own record, which every run keeps for 7 days, so a saved file you moved or deleted still
 * leaves the run its answer and first words.
 */
export function answerPath(runsDir: string, r: Pick<RunRecord, "id" | "output">): string | undefined {
  if (r.output && existsSync(r.output)) return r.output;
  const own = join(runsDir, r.id, "answer.md");
  return existsSync(own) ? own : undefined;
}

const LEAD_CHARS = 24;
/** A heading line, or a label line in capitals such as "ONE SENTENCE SUMMARY:", which says nothing about the run. */
const NOT_PROSE = /^(#|[\p{Lu}\p{N}\s&/-]+:$)/u;

/**
 * The start of a run's answer (ISC-136, 137), so runs of one pattern can be told apart: the first line of
 * prose, with list, quote and emphasis markers stripped, cut to 24 characters with "…" when more follow,
 * so every row's title is one length (24 fits beside History's time, ISC-139.1).
 */
export function answerLead(answer: string | undefined): string | undefined {
  for (const raw of (answer ?? "").split("\n")) {
    const line = raw
      .trim()
      .replace(/^(?:(?:[-*+>]|\d+[.)])\s+)+/, "")
      .replace(/[*_`]/g, "")
      .trim();
    if (!line || NOT_PROSE.test(line)) continue;
    return line.length > LEAD_CHARS ? `${line.slice(0, LEAD_CHARS).trimEnd()}…` : line;
  }
  return undefined;
}

/** "13:33", "09:47": a run's start in 24-hour time, so a row needs no AM/PM (ISC-139; the date is in the detail). */
export function timeOnly(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The answer text search reads, so a run is found by what it said, not only its pattern. */
const ANSWER_CHARS = 300;

/** Search words for a run (ISC-135.3): its input label, where it ran, and the start of its answer. */
export function runKeywords(r: Pick<RunRecord, "inputLabel" | "kind">, answer: string | undefined): string[] {
  const words = (s: string) => s.split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);
  return [
    ...words(r.inputLabel),
    isForeground(r) ? "Raycast" : "background",
    ...words((answer ?? "").slice(0, ANSWER_CHARS)),
  ];
}
