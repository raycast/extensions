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

/** A run's title in both views: its answer's lead, else its pattern (ISC-137.2). */
export const runTitle = (r: Pick<RunRecord, "pattern">, answer: string | undefined) => answerLead(answer) ?? r.pattern;

/**
 * Where a run's answer can be read (ISC-131.2, 157.2): the copy in its own private record, which every run
 * keeps for 7 days, else its saved file. The saved file sits in a folder anything can write to, so another
 * file put under its name is never shown, copied or pasted as the run's answer. Open Answer File opens it.
 */
export function answerPath(runsDir: string, r: Pick<RunRecord, "id" | "output">): string | undefined {
  const own = join(runsDir, r.id, "answer.md");
  if (existsSync(own)) return own;
  return r.output && existsSync(r.output) ? r.output : undefined;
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
