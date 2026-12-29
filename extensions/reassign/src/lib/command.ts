import {
  clockPart,
  datePart,
  formatRange,
  humanDuration,
  isIsoDate,
  isLocalDateTime,
  isoToDate,
  sliceWhole,
} from "./format";
import { shieldIdsOf, splitOccurrenceId } from "./schedule-model";

// The Ask Reassign contract: POST /command (preview) and POST /command/apply.
// reassign b8f90c0b7: lib/api/contract/command.ts and command-apply.ts.

/** One AI intent. The server sends the full intent, and apply takes it back as it is. */
export type CommandIntent = { op: string; id?: string } & Record<string, unknown>;

export interface TargetCandidate {
  id: string;
  label: string;
}

/** A question that the AI asks instead of a guess. */
export type CommandQuestion =
  | { kind: "target"; question: string; candidates: TargetCandidate[]; op: CommandIntent }
  | { kind: "choice"; question: string; options: { label: string; ops: CommandIntent[] }[] };

export type CommandMode = "line" | "braindump" | "breakdown";

/** One earlier turn, so a follow-up can refer to it. The server keeps 6 at most. */
export interface CommandTurn {
  user: string;
  plan: string;
  written?: string;
}

export interface CommandPreviewBody {
  input: string;
  mode?: CommandMode;
  breakdown?: { eventId: string; scope?: "occurrence" | "series" };
  date?: string;
  history?: CommandTurn[];
  // Always false here: an absent `apply` makes the server write.
  apply: false;
}

export interface CommandApplyBody {
  date: string;
  intents: CommandIntent[];
}

export interface CommandResponse {
  date: string;
  intents: CommandIntent[];
  questions: CommandQuestion[];
  notices: string[];
  reply?: string;
  transcript?: string;
  // Only on an apply:
  created?: { id: string; entity: "event" | "inbox"; name: string; kind?: string; start?: string; end?: string }[];
  written?: number[];
  writtenLines?: string[];
  undoToken?: string;
  expiresAt?: string;
}

/** What a preview row shows for one intent. */
export interface IntentSummary {
  title: string;
  subtitle?: string;
  day?: string; // YYYY-MM-DD, when the intent has one
  icon: "add" | "edit" | "move" | "delete" | "inbox" | "note" | "other";
}

// --- Logic -------------------------------------------------------------------

/** The server takes 1 to 60 intents in one apply. */
export const MAX_APPLY_INTENTS = 60;
/** The server keeps 6 earlier turns at most. */
export const MAX_HISTORY = 6;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIntent = (value: unknown): value is CommandIntent => isObject(value) && typeof value.op === "string";

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

function parseQuestion(value: unknown): CommandQuestion | null {
  if (!isObject(value) || typeof value.question !== "string") return null;
  if (value.kind === "target") {
    if (!isIntent(value.op) || !Array.isArray(value.candidates)) return null;
    const candidates = value.candidates
      .filter((c): c is TargetCandidate => isObject(c) && typeof c.id === "string" && typeof c.label === "string")
      .map((c) => ({ id: c.id, label: c.label }));
    return candidates.length ? { kind: "target", question: value.question, candidates, op: value.op } : null;
  }
  if (value.kind === "choice") {
    if (!Array.isArray(value.options)) return null;
    // A partial option would write a partial plan, so drop an option with a bad op.
    const options = value.options
      .filter(
        (o): o is { label: string; ops: CommandIntent[] } =>
          isObject(o) && typeof o.label === "string" && Array.isArray(o.ops) && o.ops.every(isIntent),
      )
      .map((o) => ({ label: o.label, ops: o.ops }));
    return options.length ? { kind: "choice", question: value.question, options } : null;
  }
  return null;
}

type Created = NonNullable<CommandResponse["created"]>[number];

function parseCreated(value: unknown): Created | null {
  if (!isObject(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  if (value.entity !== "event" && value.entity !== "inbox") return null;
  const out: Created = { id: value.id, entity: value.entity, name: value.name };
  if (typeof value.kind === "string") out.kind = value.kind;
  if (typeof value.start === "string") out.start = value.start;
  if (typeof value.end === "string") out.end = value.end;
  return out;
}

/** Normalize a /command or /command/apply reply. Intents keep their unknown fields, because apply sends them back. */
export function parseCommandResponse(data: unknown): CommandResponse {
  const raw = isObject(data) ? data : {};
  const out: CommandResponse = {
    date: typeof raw.date === "string" ? raw.date : "",
    intents: Array.isArray(raw.intents) ? raw.intents.filter(isIntent) : [],
    questions: Array.isArray(raw.questions)
      ? raw.questions.map(parseQuestion).filter((q): q is CommandQuestion => q !== null)
      : [],
    notices: strings(raw.notices),
  };
  if (typeof raw.reply === "string") out.reply = raw.reply;
  if (typeof raw.transcript === "string") out.transcript = raw.transcript;
  if (Array.isArray(raw.created)) out.created = raw.created.map(parseCreated).filter((c): c is Created => c !== null);
  // Absent "written" and "undoToken" stay absent: applyOutcome reads that as a fact.
  if (Array.isArray(raw.written)) out.written = raw.written.filter((n): n is number => Number.isInteger(n));
  if (Array.isArray(raw.writtenLines)) out.writtenLines = strings(raw.writtenLines);
  if (typeof raw.undoToken === "string") out.undoToken = raw.undoToken;
  if (typeof raw.expiresAt === "string") out.expiresAt = raw.expiresAt;
  return out;
}

/** The YYYY-MM-DD of an occurrence id "seriesId@YYYY-MM-DD". */
export function dayOfId(id: string): string | undefined {
  return splitOccurrenceId(id)?.date;
}

/** The day of a date or a local datetime field, or undefined. */
function dayOfField(value: unknown): string | undefined {
  if (isLocalDateTime(value)) return datePart(value);
  return typeof value === "string" && isIsoDate(value) ? value : undefined;
}

/** The day that an intent is about, when it has one. */
export function intentDay(intent: CommandIntent): string | undefined {
  return (
    dayOfField(intent.start) ??
    (typeof intent.id === "string" ? dayOfId(intent.id) : undefined) ??
    dayOfField(intent.from) ??
    dayOfField(intent.at) ??
    dayOfField(intent.actualStart) ??
    dayOfField(intent.time)
  );
}

/** The unique ids of the intents that point at an existing event or Inbox item. */
export function intentTargetIds(intents: CommandIntent[]): string[] {
  const ids = intents
    .filter((intent) => intent.op !== "create" && typeof intent.id === "string" && intent.id !== "")
    .map((intent) => intent.id as string);
  return [...new Set(ids)];
}

// Fixed English names, so a row does not change with the system locale.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function joinParts(parts: (string | undefined)[]): string | undefined {
  const kept = parts.filter((p): p is string => Boolean(p));
  return kept.length ? kept.join(" · ") : undefined;
}

/** "Fri" for a YYYY-MM-DD day. */
function weekday(day: string): string {
  return WEEKDAYS[isoToDate(day).getDay()] ?? day;
}

/** "Mon 2" for a YYYY-MM-DD day. */
function shortDay(day: string): string {
  return `${weekday(day)} ${Number(day.slice(8, 10))}`;
}

/** "Fri 18:00–19:00". An end on a later day reads "24:00" or "+1", as in formatRange. */
function span(start: unknown, end: unknown): string | undefined {
  if (!isLocalDateTime(start)) return undefined;
  const head = `${weekday(datePart(start))} ${clockPart(start)}`;
  if (!isLocalDateTime(end)) return head;
  return `${weekday(datePart(start))} ${formatRange({ start, end }).replace(" → ", "–")}`;
}

/** "30 min" or "1 h 30 min". */
function minutesText(minutes: number): string {
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${m} min`;
  const rest = m % 60;
  return rest ? `${Math.floor(m / 60)} h ${rest} min` : `${Math.floor(m / 60)} h`;
}

/** Cut a text to `max` characters with an ellipsis, and do not split a surrogate pair. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${sliceWhole(text, max - 1).trimEnd()}…`;
}

const quote = (text: string) => `“${cut(text, 60)}”`;

const SCOPE_SUFFIX: Record<string, string> = { series: " and the series", future: " and the later days" };

function scopeSuffix(intent: CommandIntent): string {
  return typeof intent.scope === "string" ? (SCOPE_SUFFIX[intent.scope] ?? "") : "";
}

/** The read name of an id, or of its series. */
function knownName(id: string, names: ReadonlyMap<string, string>): string | undefined {
  return names.get(id) ?? names.get(splitOccurrenceId(id)?.seriesId ?? "");
}

/** The name of the target: the intent name, the read name, the series name, or "an activity". */
function targetName(intent: CommandIntent, names: ReadonlyMap<string, string>): string {
  if (typeof intent.name === "string" && intent.name.trim()) return quote(intent.name.trim());
  if (typeof intent.id === "string") {
    const known = knownName(intent.id, names);
    if (known) return quote(known);
  }
  return "an activity";
}

/** "…a1b2c3": the last 6 characters of an id. An occurrence id uses its series id, not its date. */
function shortId(id: string): string {
  const bare = splitOccurrenceId(id)?.seriesId ?? id;
  return bare.length > 6 ? `…${bare.slice(-6)}` : bare;
}

/**
 * "Tue 2 · …a1b2c3" for a target with no known name, so two such rows look different.
 * Undefined when the row shows a name.
 */
function unknownTargetNote(intent: CommandIntent, names: ReadonlyMap<string, string>): string | undefined {
  if (intent.op === "create" || typeof intent.id !== "string" || !intent.id) return undefined;
  if (intent.op !== "update" && typeof intent.name === "string" && intent.name.trim()) return undefined;
  if (knownName(intent.id, names)) return undefined;
  const day = dayOfId(intent.id);
  return joinParts([day ? shortDay(day) : undefined, shortId(intent.id)]);
}

/** The changed fields of an update, for the subtitle. */
function changedFields(intent: CommandIntent): string[] {
  const parts: string[] = [];
  if (typeof intent.name === "string") parts.push(`Name: ${quote(intent.name)}`);
  if (typeof intent.kind === "string") parts.push(`Time use: ${intent.kind}`);
  if ("areaId" in intent) parts.push(intent.areaId === null ? "No area" : "Area");
  if ("activityTypeId" in intent) parts.push(intent.activityTypeId === null ? "No activity type" : "Activity type");
  if ("focusIntervals" in intent) parts.push("Focus intervals");
  const shield = shieldNote(intent.accepts);
  if (shield) parts.push(shield);
  if (typeof intent.notes === "string") {
    parts.push(intent.notes.trim() ? `Replace notes: ${first40(intent.notes)}` : "Clear notes");
  }
  if (typeof intent.appendNote === "string") parts.push(`Add to notes: ${first40(intent.appendNote)}`);
  return parts;
}

/**
 * "Shield: 1 area, 2 activity types" or "Shield: any activity" for the `accepts` of a group (#2107).
 * Null removes the shield, and an absent value is no shield (reassign#2112).
 */
function shieldNote(accepts: unknown): string | undefined {
  if (accepts === undefined) return undefined;
  if (accepts === null) return "Remove shield";
  const { areaIds, activityTypeIds } = shieldIdsOf(accepts);
  const areas = areaIds.length;
  const activities = activityTypeIds.length;
  if (!areas && !activities) return "Shield: any activity";
  const parts: string[] = [];
  if (areas) parts.push(areas === 1 ? "1 area" : `${areas} areas`);
  if (activities) parts.push(activities === 1 ? "1 activity type" : `${activities} activity types`);
  return `Shield: ${parts.join(", ")}`;
}

/** The first 40 characters of a note on one line, with an ellipsis when the note is longer. */
function first40(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= 40 ? line : cut(line, 41);
}

// The same note for a shift and for an update, because both move the later blocks.
const RIPPLE_NOTE = "Also moves the later activities";

/** "To “Work”" for a create with a calendar, "To a calendar" when the name is not known, "Reassign only" for null. */
function calendarNote(intent: CommandIntent, calendars?: ReadonlyMap<string, string>): string | undefined {
  if (intent.calendarId === null) return "Reassign only";
  if (typeof intent.calendarId !== "string" || !intent.calendarId) return undefined;
  const name = calendars?.get(intent.calendarId);
  return name ? `To ${quote(name)}` : "To a calendar";
}

/**
 * A short title for one intent, for a preview row. It never throws on a bad field.
 * `calendars` maps a calendar id to its name, for the subtitle of a create.
 */
export function summarizeIntent(
  intent: CommandIntent,
  names: ReadonlyMap<string, string>,
  calendars?: ReadonlyMap<string, string>,
): IntentSummary {
  const day = intentDay(intent);
  const note = unknownTargetNote(intent, names);
  const base = (summary: Omit<IntentSummary, "day">): IntentSummary => {
    const out: IntentSummary = { ...summary, subtitle: joinParts([summary.subtitle, note]) };
    if (!out.subtitle) delete out.subtitle;
    if (day) out.day = day;
    return out;
  };
  // An update shows the new name in the subtitle, so the title uses the old name.
  const target = targetName(intent.op === "update" ? { ...intent, name: undefined } : intent, names);
  switch (intent.op) {
    case "create":
      return base({
        title: intent.isGroup === true ? `Add group ${target}` : `Add ${target}`,
        subtitle: joinParts([
          span(intent.start, intent.end),
          typeof intent.recurrence === "string" ? "Repeats" : undefined,
          // A create with `accepts: null` makes a group with no shield, so it removes nothing.
          intent.isGroup === true && intent.accepts !== null ? shieldNote(intent.accepts) : undefined,
          calendarNote(intent, calendars),
        ]),
        icon: "add",
      });
    case "update": {
      if (isLocalDateTime(intent.start) || isLocalDateTime(intent.end)) {
        const when = isLocalDateTime(intent.start)
          ? span(intent.start, intent.end)
          : `Ends ${clockPart(intent.end as string)}`;
        return base({
          title: `Move ${target}${scopeSuffix(intent)}`,
          subtitle: joinParts([
            when,
            isLocalDateTime(intent.start) && intent.ripple === true ? RIPPLE_NOTE : undefined,
            // A group change covers the whole series (#2107).
            typeof intent.isGroup === "boolean"
              ? intent.isGroup
                ? "Becomes a group on all its days"
                : "Stops being a group on all its days"
              : undefined,
            ...changedFields(intent),
          ]),
          icon: "move",
        });
      }
      // #2107: the AI can make a group or turn one off; that covers the whole series.
      if (typeof intent.isGroup === "boolean") {
        return base({
          title: intent.isGroup ? `Make ${target} a group` : `Ungroup ${target}`,
          subtitle: joinParts(["All its days", ...changedFields(intent)]),
          icon: "edit",
        });
      }
      return base({
        title: `Change ${target}${scopeSuffix(intent)}`,
        subtitle: joinParts(changedFields(intent)),
        icon: "edit",
      });
    }
    case "shift": {
      const by = typeof intent.byMinutes === "number" && Number.isFinite(intent.byMinutes) ? intent.byMinutes : 0;
      return base({
        title: `Move ${target} ${minutesText(by)} ${by < 0 ? "earlier" : "later"}`,
        subtitle: intent.ripple === true ? RIPPLE_NOTE : undefined,
        icon: "move",
      });
    }
    case "delete":
      return base({ title: `Delete ${target}${scopeSuffix(intent)}`, icon: "delete" });
    case "clear": {
      const from = dayOfField(intent.from);
      const to = dayOfField(intent.to);
      if (!from) return base({ title: "Clear the schedule", icon: "delete" });
      const sameDay = !to || to === from;
      const times =
        sameDay && isLocalDateTime(intent.from) && isLocalDateTime(intent.to)
          ? `${clockPart(intent.from)}–${clockPart(intent.to)}`
          : undefined;
      return base({
        title: sameDay ? `Clear ${shortDay(from)}` : `Clear ${shortDay(from)} to ${shortDay(to)}`,
        subtitle: times,
        icon: "delete",
      });
    }
    case "park": {
      const minutes = typeof intent.durationMinutes === "number" ? intent.durationMinutes : undefined;
      const title = typeof intent.id === "string" ? `Move ${target} to the Inbox` : `Add ${target} to the Inbox`;
      return base({ title, subtitle: minutes ? humanDuration(minutes) : undefined, icon: "inbox" });
    }
    case "split":
      return base({
        title: isLocalDateTime(intent.at) ? `Split ${target} at ${clockPart(intent.at)}` : `Split ${target}`,
        subtitle: typeof intent.secondName === "string" ? `Second part: ${quote(intent.secondName)}` : undefined,
        icon: "edit",
      });
    case "checklist": {
      const items = strings(intent.add);
      const count = items.length === 1 ? "1 item" : `${items.length} items`;
      return base({
        title: `Add ${count} to the checklist of ${target}${scopeSuffix(intent)}`,
        subtitle: items.length ? cut(items.join(", "), 120) : undefined,
        icon: "edit",
      });
    }
    case "checklist_edit": {
      const item = typeof intent.item === "string" ? quote(intent.item) : "an item";
      const titles: Record<string, string> = {
        check: `Check ${item} in ${target}`,
        uncheck: `Uncheck ${item} in ${target}`,
        rename: `Rename ${item} in ${target}`,
        remove: `Remove ${item} from ${target}`,
      };
      const edit = typeof intent.edit === "string" ? intent.edit : "";
      return base({
        title: (titles[edit] ?? `Change ${item} in ${target}`) + scopeSuffix(intent),
        subtitle:
          edit === "rename" && typeof intent.newText === "string" ? `New text: ${quote(intent.newText)}` : undefined,
        icon: "edit",
      });
    }
    case "remember":
      return base({ title: `Remember: ${cut(typeof intent.text === "string" ? intent.text : "", 120)}`, icon: "note" });
    case "reflect": {
      const status = typeof intent.status === "string" ? intent.status : "changed";
      return base({
        title: `Mark ${target} ${status}`,
        subtitle: isLocalDateTime(intent.actualStart) ? span(intent.actualStart, intent.actualEnd) : undefined,
        icon: "edit",
      });
    }
    case "day_note": {
      const text = joinParts([
        typeof intent.wentWell === "string" ? `Went well: ${intent.wentWell}` : undefined,
        typeof intent.wentBadly === "string" ? `Went badly: ${intent.wentBadly}` : undefined,
        typeof intent.lesson === "string" ? `Lesson: ${intent.lesson}` : undefined,
      ]);
      return base({
        title: intent.replace === true ? "Replace the day note" : "Write the day note",
        subtitle: text ? cut(text, 120) : undefined,
        icon: "note",
      });
    }
    case "log_moment": {
      // The server sends mood: true or a trackerId, and the number in "value".
      const value = typeof intent.value === "number" && Number.isFinite(intent.value) ? `: ${intent.value}` : "";
      const what =
        intent.mood === true
          ? `Log mood${value}`
          : typeof intent.trackerId === "string" && intent.trackerId
            ? `Log tracker ${shortId(intent.trackerId)}${value}`
            : "Log a moment";
      return base({
        title: what,
        subtitle: isLocalDateTime(intent.time) ? clockPart(intent.time) : undefined,
        icon: "note",
      });
    }
    default:
      return base({ title: `Change: ${intent.op}`, icon: "other" });
  }
}

type TargetQuestion = Extract<CommandQuestion, { kind: "target" }>;
type ChoiceQuestion = Extract<CommandQuestion, { kind: "choice" }>;

/** The intent of a target question, with the chosen candidate as its id. */
export function answerTarget(question: TargetQuestion, candidateId: string): CommandIntent {
  if (!question.candidates.some((candidate) => candidate.id === candidateId)) {
    throw new Error(`The candidate "${candidateId}" is not in the question.`);
  }
  return { ...question.op, id: candidateId };
}

/** The intents of the chosen option of a choice question. */
export function answerChoice(question: ChoiceQuestion, optionIndex: number): CommandIntent[] {
  const option = Number.isInteger(optionIndex) ? question.options[optionIndex] : undefined;
  if (!option) throw new Error(`The option ${optionIndex} is not in the question.`);
  return option.ops.map((op) => ({ ...op }));
}

/**
 * Which sent intents wrote. "written" holds indexes into the SENT list. With no
 * "written", an undo token still shows that the apply wrote, so treat all as applied.
 */
export function applyOutcome(
  sent: CommandIntent[],
  response: CommandResponse,
): { applied: number[]; refused: number[]; lines: string[]; notices: string[] } {
  const all = sent.map((_, index) => index);
  const written = Array.isArray(response.written) ? new Set(response.written) : null;
  const applied = written ? all.filter((index) => written.has(index)) : response.undoToken ? all : [];
  const kept = new Set(applied);
  return {
    applied,
    refused: all.filter((index) => !kept.has(index)),
    lines: response.writtenLines ?? [],
    notices: response.notices,
  };
}

/** True when an undo keeps the write: the server saves a "remember" line after the commit, with no undo. */
export function survivesUndo(intent: CommandIntent | undefined): boolean {
  return intent?.op === "remember";
}

/**
 * The written lines that stay true after an undo. "writtenLines" follows the order
 * of "written", so line k belongs to sent[written[k]]. With no clear map, keep no line.
 */
export function linesAfterUndo(sent: CommandIntent[], written: number[] | undefined, lines: string[]): string[] {
  if (!written || written.length !== lines.length) return [];
  return lines.filter((_, k) => survivesUndo(sent[written[k]]));
}

/** The items of a "checklist" intent, in their order. */
export function checklistItems(intent: CommandIntent): string[] {
  return intent.op === "checklist" ? strings(intent.add) : [];
}

/** True when the preview shows one row for each item of the intent, so the user can keep single steps. */
export function splitsIntoItems(intent: CommandIntent): boolean {
  return checklistItems(intent).length >= 2;
}

/** The row of one item of a split "checklist" intent. */
export function summarizeChecklistItem(
  intent: CommandIntent,
  item: string,
  names: ReadonlyMap<string, string>,
): IntentSummary {
  const out: IntentSummary = {
    title: `Add step ${quote(item)} to ${targetName(intent, names)}${scopeSuffix(intent)}`,
    icon: "edit",
  };
  const note = unknownTargetNote(intent, names);
  if (note) out.subtitle = note;
  const day = intentDay(intent);
  if (day) out.day = day;
  return out;
}

/**
 * The intent with only the kept items, by index and in their order, so a repeated
 * text stays two items. Null when the user kept no item.
 */
export function keepChecklistItems(intent: CommandIntent, kept: readonly number[]): CommandIntent | null {
  const items = checklistItems(intent);
  const add = [...new Set(kept)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < items.length)
    .sort((a, b) => a - b)
    .map((index) => items[index]);
  return add.length ? { ...intent, add } : null;
}

const MAX_TURN_USER = 300;
/** The server cuts a plan to 1000 characters, one line for each intent, each line to 160. */
export const MAX_HISTORY_PLAN_CHARS = 1000;
export const MAX_HISTORY_PLAN_LINE = 160;
/** The server takes 4000 characters for each history string (reassign#2109). */
export const MAX_HISTORY_WRITTEN_CHARS = 4000;

/** One plan line: the row title, its time details and its day. A name with a newline must not make a new line. */
function planLine(intent: CommandIntent, names: ReadonlyMap<string, string>): string {
  // An unknown target keeps its id, as the server line does, so the next turn can name it.
  const id = typeof intent.id === "string" ? intent.id : "";
  const known = !id || names.has(id) || names.has(splitOccurrenceId(id)?.seriesId ?? "");
  const summary = summarizeIntent(intent, known ? names : new Map([...names, [id, id]]));
  const line = joinParts([summary.title, summary.subtitle, summary.day]) ?? summary.title;
  return cut(line.replace(/\s+/g, " ").trim(), MAX_HISTORY_PLAN_LINE);
}

/**
 * One history turn for a follow-up. `intents` are the intents that the user kept
 * (or sent), and `written` the writtenLines of the apply. Undone lines must not come here.
 */
export function historyTurn(
  input: string,
  preview: CommandResponse,
  opts: { intents?: CommandIntent[]; names?: ReadonlyMap<string, string>; written?: string[] } = {},
): CommandTurn {
  const intents = opts.intents ?? preview.intents;
  const names = opts.names ?? new Map<string, string>();
  const lines = intents.map((intent) => planLine(intent, names));
  // With no kept intents, the question or the reply tells the next turn what came back.
  const plan = lines.length
    ? lines.join("\n")
    : preview.questions.map((q) => q.question).join("\n") || (preview.reply ?? "");
  const turn: CommandTurn = { user: cut(input.trim(), MAX_TURN_USER), plan: cut(plan, MAX_HISTORY_PLAN_CHARS) };
  const written = (opts.written ?? []).filter((line) => line.trim()).join("\n");
  if (written) turn.written = cut(written, MAX_HISTORY_WRITTEN_CHARS);
  return turn;
}

/** Keep the last MAX_HISTORY turns. */
export function trimHistory(turns: CommandTurn[]): CommandTurn[] {
  return turns.slice(-MAX_HISTORY);
}
