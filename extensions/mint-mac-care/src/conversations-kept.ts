// AI Conversations opens on its last answer (Yukun, 2026-12-22: "一进 Raycast 就不要再重新扫描", "尽量做成像 Native
// Surface 一样丝滑"). Every opening read all of Codex's and Claude Code's conversations again, up to 10 minutes each, and
// drew one reading row until both were in; so did every Look Again and every action.
//
// Now the last whole answer is kept and listed at once, and a read behind it changes the rows where they stand:
//
// - A row is known by its file, never by Mint's id: `agents.scan` gives each conversation a new id every time.
// - No row is ever drawn above a row already listed (VM walks 12-03 V-F4 and W2-R2, `conversations-selection.ts`): rows
//   keep their places, one that is gone leaves, and a new one is listed below everything. The next opening sorts them.
// - Only a review Mint still holds is sent: within its 15 minutes, not used yet, and with none of the files written
//   since. Otherwise the action reads first and sends the fresh review for the same files.
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ConversationFamily, ConversationScan, Transcript, TranscriptScan } from "./mint-parity";
import { conversationRows } from "./mint-parity";
import { canActOn } from "./recent-answer";

/** Past this the list says too little about the Mac to be shown while Mint reads. */
export const CONVERSATIONS_MOST_MS = 30 * 24 * 60 * 60_000;

/** One tool's conversations from one of Mint's answers. `spent`: an action used its review, which serves only one. */
export type Listed<Row> = {
  at: number;
  sessionID: string;
  spent?: boolean;
  optimizationAvailable?: boolean;
  rows: Row[];
};
export type Tool = "codex" | "claude";
type Answers = { codex: Listed<ConversationFamily>; claude: Listed<Transcript> };
/** What the list holds: both tools' rows, and the order they are drawn in, by file. */
export type Held = Answers & { order: Array<{ tool: Tool; keys: string[] }> };

/** What a conversation is known by from one answer to the next: its first file. Linked copies come later in the name. */
export const familyKey = (family: ConversationFamily): string => [...family.paths].sort()[0] ?? family.id;
export const transcriptKey = (transcript: Transcript): string => transcript.path;
export const familyFiles = (family: ConversationFamily): string[] => family.paths;
export const transcriptFiles = (transcript: Transcript): string[] => [transcript.path];

export const codexListed = (scan: ConversationScan, at: number): Listed<ConversationFamily> => ({
  at,
  sessionID: scan.sessionID,
  optimizationAvailable: scan.optimizationAvailable,
  rows: conversationRows(scan),
});
export const claudeListed = (scan: TranscriptScan, at: number): Listed<Transcript> => ({
  at,
  sessionID: scan.sessionID,
  rows: [...(scan.items ?? [])].sort((a, b) => b.sizeBytes - a.sizeBytes),
});

const keysOf = (held: Answers): Record<Tool, string[]> => ({
  codex: held.codex.rows.map(familyKey),
  claude: held.claude.rows.map(transcriptKey),
});

/** A list drawn from nothing: Codex's rows, then Claude Code's, largest first. */
export function firstList(answers: Answers): Held {
  const keys = keysOf(answers);
  return {
    ...answers,
    order: [
      { tool: "codex", keys: keys.codex },
      { tool: "claude", keys: keys.claude },
    ],
  };
}

/** The order once the rows are `held`'s: every row stays where it was, a gone one leaves, a new one goes below them all. */
function reordered(order: Held["order"], held: Answers): Held["order"] {
  const now = keysOf(held);
  const next = order.map(({ tool, keys }) => {
    const there = new Set(now[tool]);
    return { tool, keys: keys.filter((key) => there.has(key)) };
  });
  for (const tool of ["claude", "codex"] as const) {
    const placed = new Set(next.filter((part) => part.tool === tool).flatMap((part) => part.keys));
    const added = now[tool].filter((key) => !placed.has(key));
    if (!added.length) continue;
    const last = next[next.length - 1];
    if (last?.tool === tool) last.keys.push(...added);
    else next.push({ tool, keys: added });
  }
  return next;
}

/**
 * The list after Mint's answers so far. With nothing listed it waits for both (`conversations-selection.ts` draws the
 * reading row meanwhile); with a list, each answer changes its own tool's rows as it lands. The same answer told twice
 * changes nothing.
 */
export function landed(held: Held | undefined, answers: Partial<Answers>): Held | undefined {
  if (!held) return answers.codex && answers.claude ? firstList(answers as Answers) : undefined;
  const codex = answers.codex && answers.codex.sessionID !== held.codex.sessionID ? answers.codex : held.codex;
  const claude = answers.claude && answers.claude.sessionID !== held.claude.sessionID ? answers.claude : held.claude;
  if (codex === held.codex && claude === held.claude) return held;
  return { codex, claude, order: reordered(held.order, { codex, claude }) };
}

/** The list once the reviews in `used` were sent: Mint takes each once, whatever comes of it. */
export function spent(held: Held, used: ReadonlySet<string>): Held {
  const mark = <Row>(listed: Listed<Row>): Listed<Row> =>
    listed.spent || !used.has(listed.sessionID) ? listed : { ...listed, spent: true };
  const [codex, claude] = [mark(held.codex), mark(held.claude)];
  return codex === held.codex && claude === held.claude ? held : { ...held, codex, claude };
}

/** The list without the conversations whose files are all gone. */
export function withoutGone(held: Held, there: (path: string) => boolean): Held {
  const codex = held.codex.rows.filter((row) => !row.paths.length || row.paths.some(there));
  const claude = held.claude.rows.filter((row) => there(row.path));
  if (codex.length === held.codex.rows.length && claude.length === held.claude.rows.length) return held;
  const next = { codex: { ...held.codex, rows: codex }, claude: { ...held.claude, rows: claude } };
  return { ...next, order: reordered(held.order, next) };
}

/** The drawn sections, top to bottom, each with its rows. */
export function heldSections(
  held: Held,
): Array<{ tool: "codex"; rows: ConversationFamily[] } | { tool: "claude"; rows: Transcript[] }> {
  const codex = new Map(held.codex.rows.map((row) => [familyKey(row), row]));
  const claude = new Map(held.claude.rows.map((row) => [transcriptKey(row), row]));
  return held.order.map(({ tool, keys }) =>
    tool === "codex"
      ? { tool, rows: keys.flatMap((key) => codex.get(key) ?? []) }
      : { tool, rows: keys.flatMap((key) => claude.get(key) ?? []) },
  );
}

/** Whether Mint takes this answer's review for `files` now: it still holds it, unused, and none was written since. */
export function actsNow(
  listed: Listed<unknown> | undefined,
  files: string[],
  writtenAt: (path: string) => number | undefined,
  now = Date.now(),
): boolean {
  if (!listed || listed.spent || !listed.sessionID || !canActOn(listed, now)) return false;
  return files.every((file) => (writtenAt(file) ?? 0) <= listed.at);
}

/** Where each tool keeps its conversations, and the folder names that hold them wherever its home is. */
const HOMES: Record<Tool, string> = { codex: join(".codex", "sessions"), claude: join(".claude", "projects") };
const HOLDS = /^(.*\/(?:sessions|archived_sessions|projects))\//;

/**
 * The folders a new conversation would be written in: each listed one's, up to the tool's own (macOS dates a folder when
 * something is added to it). Looked at with the files, so a conversation started since is read (VM walk 9: a new one was
 * not listed for 14 minutes).
 */
export function foldersOf(tool: Tool, files: string[], home = homedir()): string[] {
  const folders = new Set([join(home, HOMES[tool])]);
  for (const file of files) {
    const top = HOLDS.exec(file)?.[1];
    let folder = dirname(file);
    folders.add(folder);
    while (top && folder.length > top.length) {
      folder = dirname(folder);
      folders.add(folder);
    }
  }
  return [...folders];
}

/** The rows `picked` are now, by file: Mint's newest ids, less what is gone. */
export function sameRows<Row>(rows: Row[], picked: Row[], key: (row: Row) => string): Row[] {
  const wanted = new Set(picked.map(key));
  return rows.filter((row) => wanted.has(key(row)));
}

/** What an opening lists from the kept answer: whole, not from the future, not a month old, with a row left; else none. */
export function openedList(kept: unknown, now: number, there: (path: string) => boolean): Held | undefined {
  const answers = kept as Partial<Answers> | undefined;
  const whole = (listed: Listed<unknown> | undefined) =>
    Boolean(
      listed &&
      Array.isArray(listed.rows) &&
      Number.isFinite(listed.at) &&
      listed.at <= now &&
      now - listed.at < CONVERSATIONS_MOST_MS,
    );
  if (!whole(answers?.codex) || !whole(answers?.claude)) return undefined;
  const { codex, claude } = answers as Answers;
  const list = withoutGone(
    firstList({
      codex: { ...codex, rows: conversationRows({ sessionID: "", items: codex.rows }) },
      claude: { ...claude, rows: [...claude.rows].sort((a, b) => b.sizeBytes - a.sizeBytes) },
    }),
    there,
  );
  return list.codex.rows.length || list.claude.rows.length ? list : undefined;
}
