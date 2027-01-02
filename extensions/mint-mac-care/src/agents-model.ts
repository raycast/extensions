// AI Agents (2026-12-23; Yukun: "了解 AI 如何使用的 deep down, 而不是一个简单 delete button … 怎么不删东西，打回空间"): what
// each AI tool keeps on this Mac, and what of it can come back: with nothing deleted, safe to clean, or hers to decide.
//
// Sizes are the disk's own, measured by Raycast when the page opens (`measureAgents`, two seconds on Yukun's Mac): Mint
// records folders at its own Scans and once a day while it runs, and on 2026-12-23 its last record was five days old
// and missed 2.7 GB. The rest comes from what Mint already wrote, so opening never starts a Scan:
//   folder-shape-history.jsonl  each folder's size over time: the week's growth, and a folder Raycast may not read
//   clone-dedupe-scan.json      Optimizable: the files that can be stored smaller, and what each tool already has back
//   ai-workspace-report.json    how many conversations
//   last-scan.json              Safe to clean, Yours, and the worktrees agents left in the person's projects
//                               (`agents-rows.ts`): 48 GB on Yukun's Mac, in no folder of the tool's
// Pure: `agents-read.ts` reads the disk and the files.

import type { FolderHistory } from "./growth-history";
import { daysBefore, localDay } from "./growth-history";
import { AGENT_NAMES, REST, commonFolder, isAtOrUnder, joined, parseScanRows, toldApart } from "./agents-rows";
import type { AgentFile, ScanRow } from "./agents-rows";
import { AGENT_ROOTS, agentOf } from "./mint-model";

export { AGENT_NAMES };

/** Less than this is not offered or called a change: a tag of "2 MB back" is noise beside gigabytes. */
export const WORTH_BYTES = 10_000_000;
/** An agent that keeps less than this is not listed. */
const LISTED_BYTES = 1_000_000;
/** Rows of what an agent keeps; the rest is one more row, "Everything else". */
export const PARTS_SHOWN = 5;
/** The window "this week" looks back over. */
const WEEK_DAYS = 7;
/** How far back the history is read. */
export const LINE_DAYS = 30;

/** Tools that keep model weights, not work: a section of their own. */
const MODEL_TOOLS = new Set(["ollama", "lmStudio", "huggingFace"]);

export type AgentPart = { title: string; bytes: number; note?: string; path?: string };
export type Agent = {
  tool: string;
  title: string;
  kind: "agent" | "models";
  /** On the disk at `AgentsAnswer.at`: `back`, `safe`, `yours`, and what stays. */
  bytes: number;
  /** Optimizable: what Optimize gives back, nothing deleted, from how many files, and how much of it is copies. */
  back: number;
  backFiles: number;
  backCopies: number;
  /** What it already has back that way. */
  given: number;
  /** Safe to clean: what the tool makes again, and worktrees whose branch keeps every commit. */
  safe: number;
  /** Yours: what only the person decides. */
  yours: number;
  /** The lines of Safe to clean and Yours, and the worktrees in use, largest first. */
  files: AgentFile[];
  /** The tool's own folders that stay, in a person's words. */
  parts: AgentPart[];
  conversations?: { count: number; recent: number };
  /** Over the last week, or since the first record when there is less; undefined with one day of records. */
  week?: number;
  /** The first of its folders that is there: Show in Finder. */
  folder?: string;
};
export type AgentsAnswer = {
  /** When the sizes were measured. */
  at: number;
  /** The first reading `week` is measured from. */
  weekFrom?: number;
  /** When what can come back was looked at; undefined when it never was. */
  offerAt?: number;
  /** When Mint scanned last: past its day Mint acts on none of its rows. */
  scanAt?: number;
  agents: Agent[];
};

// ---------------------------------------------------------------------------
// Mint's files, each checked field by field: another Mint's file is read for what it has.
// ---------------------------------------------------------------------------

export type SavedFile = { path: string; bytes: number; size?: number; modifiedMs?: number; copy?: boolean };
export type SavedOffer = {
  at: number;
  files: SavedFile[];
  given: Record<string, number>;
  /** When Mint last measured `given` from the files; since then each Optimize added its estimate. */
  givenMeasuredAt?: number;
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const size = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** `clone-dedupe-scan.json` (`CloneDedupeStore.Snapshot`): the offered files inside an AI tool's folders. */
export function parseOffer(json: unknown, home: string): SavedOffer | undefined {
  const file = record(json);
  const at = typeof file.scannedAt === "string" ? Date.parse(file.scannedAt) : Number.NaN;
  if (!Number.isFinite(at)) return undefined;
  const files: SavedFile[] = [];
  for (const raw of list(file.compressions)) {
    const row = record(raw);
    if (typeof row.path !== "string" || !agentOf(row.path, home)) continue;
    files.push({
      path: row.path,
      bytes: size(row.savingBytes),
      size: size(row.size) || undefined,
      // Nanoseconds past 2^53: exact to a fraction of a millisecond, which is all that is compared.
      modifiedMs: size(row.modifiedNs) ? size(row.modifiedNs) / 1e6 : undefined,
    });
  }
  for (const raw of list(file.groups)) {
    const group = record(raw);
    const bytes = list(group.victimPrivateBytes);
    list(group.victims).forEach((path, index) => {
      if (typeof path === "string" && agentOf(path, home)) files.push({ path, bytes: size(bytes[index]), copy: true });
    });
  }
  const given: Record<string, number> = {};
  for (const [key, raw] of Object.entries(record(file.given))) {
    if (!key.startsWith("agent:")) continue;
    given[key.slice(6)] = size(record(raw).sharedBytes) + size(record(raw).compressedBytes);
  }
  const measuredAt = typeof file.givenMeasuredAt === "string" ? Date.parse(file.givenMeasuredAt) : Number.NaN;
  return { at, files, given, givenMeasuredAt: Number.isFinite(measuredAt) ? measuredAt : undefined };
}

/** What a tool's runs from Raycast gave beyond what Mint recorded for them, and when the last one ended. */
export type MeasuredMore = { bytes: number; at: number };
/** `offer` with each tool's `given` as its runs measured it, until Mint itself measures what that tool gives back. */
export function withMeasured(
  offer: SavedOffer | undefined,
  measured: Record<string, MeasuredMore>,
): SavedOffer | undefined {
  if (!offer) return undefined;
  const given = Object.entries(offer.given).map(([tool, bytes]) => [
    tool,
    bytes > 0 ? Math.max(0, bytes + moreSince(measured[tool], offer.givenMeasuredAt)) : 0,
  ]);
  return { ...offer, given: Object.fromEntries(given) };
}
/** Once Mint measured the files after a run, its figure is the real one: adding the run's again would count it twice. */
export const moreSince = (more: MeasuredMore | undefined, givenMeasuredAt: number | undefined): number =>
  more && !(givenMeasuredAt !== undefined && givenMeasuredAt >= more.at) ? more.bytes : 0;

export type ReportTool = {
  bytes: number;
  conversations?: { count: number; recent: number };
  parts: Array<{ name: string; bytes: number }>;
};
export type AgentReport = { at: number; tools: Record<string, ReportTool> };

/** `ai-workspace-report.json`: a conversation is one a person started, never a helper run of the agent's own. */
export function parseReport(json: unknown): AgentReport | undefined {
  const file = record(json);
  const at = typeof file.generatedAt === "string" ? Date.parse(file.generatedAt) : Number.NaN;
  if (!Number.isFinite(at)) return undefined;
  const tools: AgentReport["tools"] = {};
  for (const raw of list(file.tools)) {
    const row = record(raw);
    if (typeof row.tool !== "string") continue;
    const sessions = record(row.sessions);
    const count = Math.max(0, size(sessions.count) - size(sessions.subagentCount));
    const recent = list(sessions.activeSessions).filter((entry) => {
      const session = record(entry);
      if (session.isSubagent === true) return false;
      const used = Date.parse(String(session.lastUsedAt ?? session.modifiedAt ?? ""));
      return Number.isFinite(used) && at - used < WEEK_DAYS * 86_400_000;
    }).length;
    tools[row.tool] = {
      bytes: size(row.totalBytes),
      conversations: count ? { count, recent: Math.min(recent, count) } : undefined,
      parts: list(row.segments).map((entry) => {
        const segment = record(entry);
        return { name: typeof segment.name === "string" ? segment.name : "", bytes: size(segment.bytes) };
      }),
    };
  }
  return { at, tools };
}

export type ScanClaims = { at?: number; rows: ScanRow[]; paths: string[] };

/**
 * `last-scan.json`: the rows that are an AI tool's, and every row that keeps its files, so a file under one is not
 * offered twice. A person's own large file or copy is shared before it is a choice (`CloneDedupeStore.presentedFindings`),
 * so those rows keep nothing.
 */
export function parseClaims(json: unknown, home: string): ScanClaims {
  const paths = list(record(record(json).result).items).flatMap((raw) => {
    const row = record(raw);
    const keeps = row.category !== "large-files" && row.category !== "duplicates";
    return keeps && typeof row.path === "string" && row.path.startsWith("/") ? [row.path] : [];
  });
  return { ...parseScanRows(json, home), paths };
}

// ---------------------------------------------------------------------------
// What an agent keeps, in a person's words.
// ---------------------------------------------------------------------------

type PartName = { title: string; note?: string };
const CONVERSATIONS: PartName = { title: "Conversations" };
const CACHES: PartName = { title: "Caches", note: "made again" };
const MODELS: PartName = { title: "Models" };
/** Folder names Mint knows, by tool (`*`: any tool). A name not here is part of "Everything else", unless it is large. */
const PART_NAMES: Record<string, Record<string, PartName>> = {
  "*": {
    worktrees: { title: "Worktrees" },
    plugins: { title: "Plugins" },
    skills: { title: "Skills" },
    extensions: { title: "Extensions" },
    logs: { title: "Logs" },
    log: { title: "Logs" },
    databases: { title: "Databases" },
    tmp: { title: "Temporary files" },
    ".tmp": { title: "Temporary files" },
    attachments: { title: "Attachments" },
    models: MODELS,
  },
  codex: {
    sessions: CONVERSATIONS,
    archived_sessions: { title: "Archived conversations" },
    generated_images: { title: "Pictures it made" },
    "computer-use": { title: "Computer use" },
    "codex-runtimes": { title: "Runtime cache" },
  },
  claudeCode: { projects: CONVERSATIONS, "file-history": { title: "File versions" } },
  claudeDesktop: {
    vm_bundles: { title: "Virtual machine", note: "downloads again" },
    "claude-code-vm": { title: "Virtual machine", note: "downloads again" },
    "claude-code": { title: "Its own Claude Code" },
    "claude-code-fixed": { title: "Its own Claude Code" },
    "scratch-workspaces": { title: "Workspaces" },
    "local-agent-mode-sessions": { title: "Agent sessions" },
  },
  cursor: {
    User: { title: "Chats and settings" },
    projects: { title: "Projects" },
    snapshots: { title: "File versions" },
  },
  geminiCLI: {
    tmp: CONVERSATIONS,
    history: { title: "File versions" },
    antigravity: { title: "Antigravity" },
    "antigravity-cli": { title: "Antigravity" },
    "antigravity/brain": { title: "Working files" },
    "antigravity-cli/brain": { title: "Working files" },
    "antigravity/conversations": CONVERSATIONS,
    "antigravity-cli/conversations": CONVERSATIONS,
  },
  copilotCLI: { "session-state": CONVERSATIONS },
  huggingFace: { hub: MODELS, xet: CACHES, datasets: { title: "Datasets" } },
};
/** Folders that say nothing by themselves (Gemini's 3.5 GB were all "Antigravity"): what is in them is listed. */
export const OPENED_FOLDERS: Record<string, string[]> = { geminiCLI: ["antigravity", "antigravity-cli"] };
const CACHE_NAME = /cache|cacheddata|blob_storage|dawn|shipit|\bgpu/i;

function partName(tool: string, name: string): PartName | undefined {
  const known = PART_NAMES[tool]?.[name] ?? PART_NAMES["*"][name];
  return known ?? (CACHE_NAME.test(name) ? CACHES : /^update\./i.test(name) ? { title: "App update" } : undefined);
}

/** What a file of an AI tool is part of, in the words above ("Conversations", "Logs"); undefined for another's file. */
export function agentPart(path: string, home: string): string | undefined {
  const tool = agentOf(path, home);
  const root = AGENT_ROOTS.find(([key]) => key === tool)?.[1].find((folder) => path.startsWith(`${home}/${folder}/`));
  if (!tool || root === undefined) return undefined;
  const [folder, inside] = path.slice(home.length + root.length + 2).split("/");
  const name = OPENED_FOLDERS[tool]?.includes(folder) && inside ? `${folder}/${inside}` : folder;
  return partName(tool, name)?.title ?? REST;
}

/** `rows` under their names, largest first, five at most, adding up to `total`. */
function partsOf(tool: string, total: number, rows: FolderPart[]): AgentPart[] {
  const named = new Map<string, AgentPart>();
  for (const row of rows) {
    if (row.bytes <= 0) continue;
    // A large folder Mint has no word for goes by its own name; a small one is not worth a strange word.
    const large = row.bytes >= Math.max(100_000_000, total * 0.1) && /^[\w][\w .-]*$/.test(row.name);
    const name = partName(tool, row.name) ?? (large && row.name !== "other" ? { title: row.name } : undefined);
    if (!name) continue;
    const part = named.get(name.title) ?? { ...name, bytes: 0, path: row.path };
    part.bytes += row.bytes;
    named.set(name.title, part);
  }
  const every = [...named.values()].sort((a, b) => b.bytes - a.bytes);
  // Parts of a small tool measured another way can pass its total: the total is what is said.
  if (every.reduce((sum, part) => sum + part.bytes, 0) > total * 1.001) return [];
  // "Caches 893 KB" in a tool of 3.6 GB is part of the rest.
  const all = every.filter((part) => part.bytes >= Math.min(WORTH_BYTES, total * 0.02));
  const shown = all.slice(0, PARTS_SHOWN - 1);
  const rest = total - shown.reduce((sum, part) => sum + part.bytes, 0);
  if (all.length === PARTS_SHOWN && rest - all[PARTS_SHOWN - 1].bytes < WORTH_BYTES) return all;
  // "Everything else 4 KB" says nothing.
  const says = rest >= Math.min(WORTH_BYTES, total * 0.02);
  return shown.length && says ? [...shown, { title: REST, bytes: rest }] : shown;
}

// ---------------------------------------------------------------------------
// The answer.
// ---------------------------------------------------------------------------

/** The folders of the history AI Agents reads: each tool's, and what is directly in them. */
export function agentFolders(home: string): (path: string) => boolean {
  const roots = AGENT_ROOTS.flatMap(([, relative]) => relative.map((root) => `${home}/${root}`));
  const known = new Set(roots);
  return (path) => known.has(path) || known.has(path.slice(0, path.lastIndexOf("/")));
}

export type FolderPart = { name: string; bytes: number; path?: string };
/** What a tool keeps now, as the disk says it; `more`: in folders Mint does not call the tool's (`MORE_ROOTS`). */
export type LiveTool = { bytes: number; parts: FolderPart[]; folder: string; more?: FolderPart[] };
export type LiveSizes = { at: number; tools: Record<string, LiveTool> };
/** One day's sizes by tool, kept by Raycast: a trend on a Mac where Mint has not recorded one yet. */
export type LiveDay = { at: number; tools: Record<string, number> };
/** A look at Optimizable Raycast asked for: Mint answers it and keeps no record of its own. */
export type LookedOffer = { at: number; back: Record<string, OfferedSum> };
export type OfferedSum = { bytes: number; files: number; copies?: number };

export type AgentsInput = {
  home: string;
  /** False without Mint: a tool is then what it is made of, whatever an older Scan of Mint's said of it. */
  mint?: boolean;
  live?: LiveSizes;
  /** Raycast's own readings of the days before. */
  days?: LiveDay[];
  history?: FolderHistory;
  report?: AgentReport;
  offer?: SavedOffer;
  look?: LookedOffer;
  claims?: ScanClaims;
  /** Whether an offered file is still as Mint measured it. */
  unchanged?: (file: SavedFile) => boolean;
  /** Whether a row of the Scan is still there. */
  present?: (path: string) => boolean;
};

/** Undefined when nothing here has been measured, by Raycast or by Mint. */
export function agentsAnswer(input: AgentsInput): AgentsAnswer | undefined {
  const { home, live, history, report } = input;
  const { offer, look, claims } = input.mint === false ? {} : input;
  const at = live?.at ?? history?.newestAt ?? report?.at;
  if (at === undefined) return undefined;

  const back = new Map<string, OfferedSum>();
  const offered = new Map<string, SavedFile[]>();
  const looked = look && look.at > (offer?.at ?? 0) ? look : undefined;
  if (looked) for (const [tool, sum] of Object.entries(looked.back)) back.set(tool, sum);
  else {
    const claimed = new Set(claims?.paths ?? []);
    const underClaim = (path: string) => {
      for (let up = path; up.length > home.length; up = up.slice(0, up.lastIndexOf("/")))
        if (claimed.has(up)) return true;
      return false;
    };
    for (const file of offer?.files ?? []) {
      const tool = agentOf(file.path, home);
      if (!tool || file.bytes <= 0 || underClaim(file.path) || input.unchanged?.(file) === false) continue;
      const sum = back.get(tool) ?? { bytes: 0, files: 0, copies: 0 };
      const copies = (sum.copies ?? 0) + (file.copy ? file.bytes : 0);
      back.set(tool, { bytes: sum.bytes + file.bytes, files: sum.files + 1, copies });
      const files = offered.get(tool);
      if (files) files.push(file);
      else offered.set(tool, [file]);
    }
  }
  const scanned = new Map<string, ScanRow[]>();
  for (const row of claims?.rows ?? [])
    if (input.present?.(row.path) !== false) scanned.set(row.tool, [...(scanned.get(row.tool) ?? []), row]);

  const ids = new Map<string, number>(history?.paths.map((path, id) => [path, id]));
  const kids = new Map<string, number[]>();
  history?.paths.forEach((path, id) => {
    const parent = path.slice(0, path.lastIndexOf("/"));
    kids.set(parent, [...(kids.get(parent) ?? []), id]);
  });
  const columns = history?.kib ?? [];
  const last = columns.length - 1;
  const bytesAt = (column: number, id: number): number | null => {
    const kib = id < columns[column].length ? columns[column][id] : -1;
    return kib >= 0 ? kib * 1024 : null;
  };

  // Every reading before this one: Mint's, and Raycast's own for the days Mint has none of.
  type Reading = { at: number; day: number; of: (tool: string, roots: string[]) => number | null };
  const past: Reading[] = columns.map((_, column) => ({
    at: history!.readAt[column],
    day: history!.days[column],
    of: (_tool, roots) => {
      const sizes = roots.flatMap((root) => ids.get(root) ?? []).map((id) => bytesAt(column, id));
      const known = sizes.filter((bytes) => bytes !== null);
      return known.length ? known.reduce((sum, bytes) => sum + bytes, 0) : null;
    },
  }));
  const recorded = new Set(past.map((reading) => reading.day));
  for (const day of input.days ?? []) {
    if (recorded.has(localDay(day.at))) continue;
    past.push({ at: day.at, day: localDay(day.at), of: (tool) => day.tools[tool] ?? null });
  }
  past.sort((a, b) => a.at - b.at);
  // With sizes measured now, today's earlier readings are the past; without, the newest reading is the present.
  const present = live ? undefined : past.pop();
  // The last reading a week or more before now; the first one when the record is younger.
  const target = daysBefore(localDay(at), WEEK_DAYS);
  const start = past.reduce((found, reading, index) => (reading.day <= target ? index : found), 0);

  const agents: Agent[] = [];
  for (const [tool, relative] of AGENT_ROOTS) {
    const roots = relative.map((root) => `${home}/${root}`);
    const now = live?.tools[tool];
    // A folder Raycast may not read (another app's container) is as Mint last recorded it.
    const recordedNow = now ? null : ((present ?? past[past.length - 1])?.of(tool, roots) ?? null);
    const reported = report?.tools[tool];
    // Raycast looked and it is not there: gone, whatever an older record says.
    if (live && !now && !roots.some((root) => unreadable(root, home))) continue;
    const inside = now?.bytes ?? recordedNow ?? reported?.bytes ?? 0;
    const own = [...(now?.more ?? [])];
    // A row in none of the tool's folders is counted beside them: a worktree in the person's project.
    const isOutside = (row: AgentFile) =>
      agentOf(row.path, home) !== tool && !own.some((part) => part.path && isAtOrUnder(row.path, part.path));
    const rows = scanned.get(tool) ?? [];
    const outside = rows.filter(isOutside).reduce((sum, row) => sum + row.bytes, 0);
    const measuredHere = inside + own.reduce((sum, part) => sum + part.bytes, 0);
    const bytes = measuredHere + outside;
    if (bytes < LISTED_BYTES) continue;
    const folders: FolderPart[] =
      now?.parts ??
      (recordedNow !== null
        ? roots.flatMap((root) =>
            (kids.get(root) ?? []).map((id) => ({
              name: history!.paths[id].slice(root.length + 1),
              bytes: bytesAt(last, id) ?? 0,
              path: history!.paths[id],
            })),
          )
        : (reported?.parts ?? []));
    const before = past.map((reading) => reading.of(tool, roots));
    const known = before.some((size) => size !== null);
    const measured = now !== undefined || recordedNow !== null;
    const offeredHere = Math.min(back.get(tool)?.bytes ?? 0, measuredHere);
    const ways = waysOf({
      tool,
      home,
      rows,
      isOutside,
      folders: [...folders, ...own],
      files: offered.get(tool) ?? [],
      // A look from Raycast says how much, not which files: it is taken off the conversations first.
      unplaced: looked ? offeredHere : 0,
      room: measuredHere - offeredHere,
      archives: input.mint !== false,
    });
    agents.push({
      tool,
      title: AGENT_NAMES[tool] ?? tool,
      kind: MODEL_TOOLS.has(tool) ? "models" : "agent",
      bytes,
      back: offeredHere,
      backFiles: back.get(tool)?.files ?? 0,
      backCopies: Math.min(back.get(tool)?.copies ?? 0, offeredHere),
      given: offer?.given[tool] ?? 0,
      ...ways,
      conversations: reported?.conversations,
      // Never in a record: new here, or a folder Mint was told to leave alone. No growth is claimed for it.
      week: measured && known ? inside - (before[start] ?? 0) : undefined,
      folder: now?.folder ?? roots.find((root) => ids.has(root)) ?? roots[0],
    });
  }
  agents.sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title));
  return {
    at,
    weekFrom: past.length ? past[start].at : undefined,
    offerAt: looked?.at ?? (offer ? offer.at : undefined),
    scanAt: claims?.at,
    agents,
  };
}

/** Folders a person put conversations away in: hers to delete, in AI Conversations. */
const ARCHIVES: Record<string, string> = { codex: "archived_sessions" };
const TALK_FOLDERS = new Set(["sessions", "projects"]);

/** One tool's rows and folders by how they come back, no byte in two of them, each less what Optimize gives back. */
function waysOf(input: {
  tool: string;
  home: string;
  rows: ScanRow[];
  isOutside: (row: AgentFile) => boolean;
  folders: FolderPart[];
  files: SavedFile[];
  unplaced: number;
  /** What the tool's own folders hold beyond what Optimize gives back. */
  room: number;
  /** Whether archived conversations are the person's to choose here. */
  archives: boolean;
}): Pick<Agent, "safe" | "yours" | "files" | "parts"> {
  const { tool, rows, files, isOutside } = input;
  const offeredUnder = (path: string) =>
    files.reduce((sum, file) => (isAtOrUnder(file.path, path) ? sum + file.bytes : sum), 0);
  let room = Math.max(0, input.room);
  // A Scan's size can be older than the folder's: what is left of the folder is the most a row in it can be.
  const fits = (bytes: number) => {
    const taken = Math.min(bytes, room);
    room -= taken;
    return taken;
  };
  const placed: AgentFile[] = [];
  const claimed: Array<{ path: string; bytes: number }> = [];
  for (const row of [...rows].sort((a, b) => b.bytes - a.bytes)) {
    if (isOutside(row)) {
      placed.push(row);
      continue;
    }
    const bytes = fits(Math.max(0, row.bytes - offeredUnder(row.path)));
    if (bytes <= 0) continue;
    placed.push({ ...row, bytes });
    claimed.push({ path: row.path, bytes });
  }
  // What stays of each folder once its rows and its offered files are taken out.
  let unplaced = input.unplaced;
  const talkFirst = (part: FolderPart) => (TALK_FOLDERS.has(part.name) ? 0 : 1);
  const left = [...input.folders]
    .sort((a, b) => talkFirst(a) - talkFirst(b) || b.bytes - a.bytes)
    .map((part) => {
      const { path } = part;
      const under = path
        ? offeredUnder(path) + claimed.reduce((sum, row) => (isAtOrUnder(row.path, path) ? sum + row.bytes : sum), 0)
        : 0;
      const bytes = Math.max(0, part.bytes - under);
      const taken = Math.min(unplaced, bytes);
      unplaced -= taken;
      return { ...part, bytes: bytes - taken };
    });
  const archive = input.archives ? left.find((part) => part.name === ARCHIVES[tool]) : undefined;
  if (archive && archive.bytes >= WORTH_BYTES)
    placed.push({
      way: "yours",
      kind: "archive",
      title: "Archived conversations",
      path: archive.path ?? `${input.home}/.codex/${archive.name}`,
      bytes: fits(archive.bytes),
    });
  const kept = left.filter((part) => part !== archive || archive.bytes < WORTH_BYTES);
  const many = (kind: AgentFile["kind"]) =>
    commonFolder(placed.filter((row) => row.kind === kind).map((row) => row.path));
  const some = joined(placed, "pictures", () => "Conversation pictures", many("pictures"));
  const lines = joined(
    some,
    "inUse",
    (count) => `${count} ${count === 1 ? "worktree" : "worktrees"} in use`,
    many("inUse"),
  );
  const sum = (way: AgentFile["way"]) => lines.reduce((total, row) => (row.way === way ? total + row.bytes : total), 0);
  return {
    safe: sum("safeToClean"),
    yours: sum("yours"),
    files: toldApart(lines).sort((a, b) => b.bytes - a.bytes),
    parts: partsOf(tool, room, kept),
  };
}

/** Another app's container: macOS asks the person before Raycast may look inside, so Raycast never looks. */
export const unreadable = (path: string, home: string): boolean =>
  path.startsWith(`${home}/Library/Containers/`) || path.startsWith(`${home}/Library/Group Containers/`);

/** The whole Mac's AI tools in one line of figures: the widget and the page say the same ones. */
export type AgentsTotal = {
  bytes: number;
  /** What can come back without a choice to make: Optimizable and Safe to clean. */
  ready: number;
  back: number;
  safe: number;
  /** What only the person decides. */
  yours: number;
  given: number;
  /** What the tools that grew added in the window; undefined with no earlier reading. A shrinking one hides nothing. */
  grew?: number;
  /** The tool behind most of it, when one is. */
  mostly?: string;
};
/** Optimizable and Safe to clean of one tool, each only when it is worth a press. */
export const readyBytes = (agent: Pick<Agent, "back" | "safe">): number =>
  (isWorth(agent.back) ? agent.back : 0) + (isWorth(agent.safe) ? agent.safe : 0);

export function agentsTotal(agents: Agent[]): AgentsTotal {
  const sum = (value: (agent: Agent) => number) => agents.reduce((total, agent) => total + value(agent), 0);
  const known = agents.filter((agent) => agent.week !== undefined);
  const growing = known.filter((agent) => agent.week! >= WORTH_BYTES).sort((a, b) => b.week! - a.week!);
  const grew = growing.reduce((total, agent) => total + agent.week!, 0);
  return {
    bytes: sum((agent) => agent.bytes),
    ready: sum(readyBytes),
    back: sum((agent) => (isWorth(agent.back) ? agent.back : 0)),
    safe: sum((agent) => (isWorth(agent.safe) ? agent.safe : 0)),
    yours: sum((agent) => (isWorth(agent.yours) ? agent.yours : 0)),
    given: sum((agent) => agent.given),
    grew: known.length ? grew : undefined,
    mostly: growing.length && (growing.length === 1 || growing[0].week! >= grew / 2) ? growing[0].title : undefined,
  };
}

export const isWorth = (bytes: number): boolean => bytes >= WORTH_BYTES;
/**
 * Whether what can come back is the news, else what is up to the person: 25 MB of caches beside 16.4 GB of worktrees
 * (Yukun's Mac, 2026-12-24) keeps its row and is not the large figure.
 */
export const readyLeads = (ready: number, yours: number, whole: number): boolean =>
  isWorth(ready) && (!isWorth(yours) || ready >= whole * 0.01);

/** One figure of the home-screen widget, the most telling first: a narrow card shows only the first. */
export type AgentStat = { id: string; bytes: number; signed?: boolean; title: string; tooltip: string; tool?: string };
/** A Scan this old may offer less, or more, than there is: the widget marks what came from it. */
const STALE_MS = 7 * 86_400_000;
export const isStaleOffer = (offerAt: number | undefined, now: number): boolean =>
  offerAt !== undefined && now - offerAt > STALE_MS;

/** The widget measures again every ten minutes it is on screen: figures older than this are not from now. */
const OLD_FIGURES_MS = 60 * 60_000;
/**
 * Whether the widget's figures are from before: its last look ended without an answer, or the disk gave none and Mint's
 * record, days old, stands in. Not while the first look is on its way: the kept figures are about to be replaced.
 */
export const isOldRead = (
  at: number | undefined,
  state: { failed: boolean; loading: boolean },
  now = Date.now(),
): boolean => state.failed || (at !== undefined && !state.loading && now - at > OLD_FIGURES_MS);

/** What the widget says with no figure to show: still at it, no answer for now, or no AI tool here. */
export function widgetEmpty(measured: boolean, old: boolean): { title: string; subtitle?: string } {
  if (old) return { title: "Not measured yet", subtitle: "Open AI Agents to measure" };
  if (!measured) return { title: "Measuring…" };
  return { title: "No AI tools here yet", subtitle: "Claude Code, Codex and Cursor show up once you use them" };
}

/** The widget's figures (draft words for Yukun). `windowOf` says the window as the page does ("in 7 days"). */
export function agentStats(answer: AgentsAnswer, windowOf: (from: number, to: number) => string): AgentStat[] {
  if (!answer.agents.length) return [];
  const total = agentsTotal(answer.agents);
  const largest = answer.agents[0];
  const stats: AgentStat[] = [
    {
      id: "total",
      bytes: total.bytes,
      title: "AI on this Mac",
      tooltip: `Most of it ${largest.title}`,
      tool: largest.tool,
    },
  ];
  if (total.grew !== undefined && total.grew >= WORTH_BYTES && answer.weekFrom !== undefined) {
    const when = windowOf(answer.weekFrom, answer.at);
    const week = when === "in 7 days" ? "This week" : `${when[0].toUpperCase()}${when.slice(1)}`;
    const tool = answer.agents.find((agent) => agent.title === total.mostly);
    stats.push({
      id: "grew",
      bytes: total.grew,
      signed: true,
      title: tool ? `${week}, mostly ${tool.title}` : week,
      tooltip: `What your AI tools added ${when}`,
      tool: tool?.tool,
    });
  }
  if (readyLeads(total.ready, total.yours, total.bytes)) {
    const most = [...answer.agents].sort((a, b) => readyBytes(b) - readyBytes(a))[0];
    // Which part of it deletes nothing, and which does: never "nothing deleted" over caches.
    const tooltip = !total.safe ? "Nothing deleted" : !total.back ? "Safe to clean" : "Some of it with nothing deleted";
    stats.push({ id: "back", bytes: total.ready, title: "Can come back", tooltip, tool: most.tool });
  } else if (isWorth(total.yours)) {
    const most = [...answer.agents].sort((a, b) => b.yours - a.yours)[0];
    stats.push({ id: "yours", bytes: total.yours, title: "Up to you", tooltip: "You decide", tool: most.tool });
  }
  if (total.given >= WORTH_BYTES) {
    const most = [...answer.agents].sort((a, b) => b.given - a.given)[0];
    stats.push({
      id: "given",
      bytes: total.given,
      title: "Already back",
      tooltip: "Nothing was deleted",
      tool: most.tool,
    });
  }
  return stats;
}
