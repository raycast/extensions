// What an AI tool keeps, by how it comes back (Yukun, 2026-12-23: "通过哪种方式，比如说无损的拿回哪些，垃圾是哪些，然后哪些用户
// 觉得自己决定不想要可以拿回来", then "就按这版做"). Four ways, the Disk page's own groups:
//   Optimizable    stored smaller or shared, nothing deleted (`clone-dedupe-scan.json`, counted in agents-model.ts)
//   Safe to clean  what the tool makes again, and worktrees whose branch keeps every commit
//   Yours          what Mint never decides: worktrees, a virtual machine, archived conversations, pictures in them
//   Keep           in use, or simply the tool's own
// The rows are Mint's last Scan's (`last-scan.json`), so the page never scans; `disk.saved` checks each one again
// before anything goes. Pure.

import { agentOf } from "./mint-model";
import type { FileIdentity } from "./mint-parity";
import { lineFits } from "./mint-visuals";
import type { GroupKey } from "./mint-visuals";

/** Each tool by its own name (`AIWorkspaceTool.displayName`): unlike Free Disk's chips, both Claudes are listed. */
export const AGENT_NAMES: Record<string, string> = {
  codex: "Codex",
  claudeCode: "Claude Code",
  claudeDesktop: "Claude Desktop",
  cursor: "Cursor",
  geminiCLI: "Gemini CLI",
  copilotCLI: "GitHub Copilot CLI",
  windsurf: "Windsurf",
  vsCodeAIExtensions: "VS Code AI extensions",
  chatGPTDesktop: "ChatGPT",
  kiro: "Kiro",
  openCode: "OpenCode",
  continueDev: "Continue",
  kimiCode: "Kimi Code",
  goose: "goose",
  ollama: "Ollama",
  lmStudio: "LM Studio",
  huggingFace: "Hugging Face",
};

/** What a tool keeps outside the folders Mint calls its own (`AGENT_ROOTS` mirrors Mint's list, so it stays as it is). */
export const MORE_ROOTS: Record<string, string[]> = { codex: [".cache/codex-runtimes"] };

/**
 * cache: made again · finished: a worktree whose branch keeps every commit · worktree: any other an agent left ·
 * build: what a build made inside one · inUse: a worktree Mint leaves alone · pictures: inside conversations · archive: conversations the person archived ·
 * machine: a virtual machine · model: a local model · media: a picture or video of the tool's · part: a folder of the tool's own
 */
export type FileKind =
  | "cache"
  | "finished"
  | "build"
  | "worktree"
  | "inUse"
  | "pictures"
  | "archive"
  | "machine"
  | "model"
  | "media"
  | "part";
export type AgentFile = {
  /** The row's id in Mint's last Scan, which `disk.clean` takes; none for a line that is not one row of it. */
  id?: string;
  way: Exclude<GroupKey, "optimizable">;
  kind: FileKind;
  title: string;
  path: string;
  bytes: number;
  /** How many the line stands for. */
  count?: number;
  /** The file itself, read just before it was sent to the Trash: what `Delete from Trash` looks for. */
  identity?: FileIdentity;
};
export type ScanRow = AgentFile & { tool: string };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const baseName = (path: string): string => path.split("/").filter(Boolean).pop() ?? path;
export const isAtOrUnder = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);

/** The tool whose worktree a path is in, by its layout, and what tells that worktree from another of the same name. */
export function worktreeOf(path: string): { tool: string; place: string } | undefined {
  const codex = path.match(/\/\.codex\/worktrees\/([^/]+)\/[^/]+/);
  if (codex) return { tool: "codex", place: codex[1] };
  const claude = path.match(/\/([^/.][^/]*)\/\.claude\/worktrees\/[^/]+/);
  return claude ? { tool: "claudeCode", place: claude[1] } : undefined;
}

/** The tool a path belongs to, else the one Mint's row names (a worktree is in the person's project, not the tool's). */
export function toolOf(path: string, source: unknown, home: string): string | undefined {
  const more = Object.entries(MORE_ROOTS).find(([, roots]) =>
    roots.some((root) => isAtOrUnder(path, `${home}/${root}`)),
  );
  return (
    agentOf(path, home) ??
    more?.[0] ??
    worktreeOf(path)?.tool ??
    Object.keys(AGENT_NAMES).find((tool) => AGENT_NAMES[tool] === source)
  );
}

const YOURS: Record<string, FileKind> = {
  "agent-worktree": "worktree",
  "agent-worktree-restorable": "worktree",
  "agent-worktree-orphaned": "worktree",
  "agent-worktree-released": "worktree",
  "app-redownloadable-data": "machine",
  "model-download-cache": "model",
  "media-file": "media",
  "conversation-pictures": "pictures",
};
const SAFE_WORKTREE = "agent-worktree-finished";
const IN_USE_WORKTREE = "agent-worktree-in-use";

/** What a build made: Mint lists it apart from the worktree it is in, whose own size leaves it out. */
const BUILD_OUTPUT = new Set(["repo-build-output", "extended-project-rebuild", "extended-project-redownload"]);

/** Which group the Disk page puts a row of the Scan in (`DiskDecisionPolicy`); undefined: part of what the tool keeps. */
function placeOf(row: Record<string, unknown>): Pick<AgentFile, "way" | "kind"> | undefined {
  const reason = typeof row.matchReason === "string" ? row.matchReason : "";
  if (reason === IN_USE_WORKTREE) return { way: "keep", kind: "inUse" };
  if (row.maxRecommendedAction === "protected") return undefined;
  if (reason === SAFE_WORKTREE) return { way: "safeToClean", kind: "finished" };
  if (YOURS[reason]) return { way: "yours", kind: YOURS[reason] };
  // Build output anywhere else is the person's project, not an agent's.
  if (BUILD_OUTPUT.has(reason)) return worktreeOf(String(row.path)) ? { way: "safeToClean", kind: "build" } : undefined;
  return row.maxRecommendedAction === "trash" ? { way: "safeToClean", kind: "cache" } : undefined;
}

/** A row's name in a list: what Mint calls it, without where it is and what is said about it. */
export function rowTitle(label: string, path: string, kind: FileKind): string {
  if (kind === "machine") return /\bcowork\b/i.test(label) ? "Cowork virtual machine" : "Virtual machine";
  if (kind === "media") return baseName(path);
  if (kind === "build") return path.split("/").slice(-2).join("/");
  const name = label
    .split(" · ")[0]
    .split(" — ")[0]
    .replace(/\s*\(~?\/[^)]*\)$/, "");
  return name.trim() || baseName(path);
}

/** What Mint says about a row, as sentences: "No uncommitted changes. 4 ignored files only here (out/). Changed 29 days ago." */
export function rowFacts(label: string): string {
  return label
    .split(" · ")
    .slice(1)
    .map((fact) => fact.trim())
    .filter(Boolean)
    .map((fact) => `${fact[0].toUpperCase()}${fact.slice(1)}${/[.!?]$/.test(fact) ? "" : "."}`)
    .join(" ");
}

/** Mint's last Scan: when it was, and the rows that are an AI tool's. */
export function parseScanRows(json: unknown, home: string): { at?: number; rows: ScanRow[] } {
  const file = record(json);
  const result = record(file.result);
  const rows: ScanRow[] = [];
  for (const raw of [...list(result.items), ...list(result.reportOnlyItems)]) {
    const row = record(raw);
    if (typeof row.path !== "string" || !row.path.startsWith("/")) continue;
    const place = placeOf(row);
    const tool = place && toolOf(row.path, row.sourceDisplayName, home);
    const bytes = typeof row.sizeBytes === "number" && row.sizeBytes > 0 ? row.sizeBytes : 0;
    if (!place || !tool || !bytes) continue;
    rows.push({
      ...place,
      tool,
      ...(typeof row.id === "string" ? { id: row.id } : {}),
      title: rowTitle(typeof row.label === "string" ? row.label : "", row.path, place.kind),
      path: row.path,
      bytes,
    });
  }
  const at = typeof file.savedAt === "string" ? Date.parse(file.savedAt) : Number.NaN;
  return { ...(Number.isFinite(at) ? { at } : {}), rows };
}

/** Rows that are acted on together are one line: 164 conversations with pictures, 32 worktrees in use. */
export function joined(rows: AgentFile[], kind: FileKind, title: (count: number) => string, path: string): AgentFile[] {
  const those = rows.filter((row) => row.kind === kind);
  if (!those.length) return rows;
  const one: AgentFile = {
    way: those[0].way,
    kind,
    title: title(those.length),
    path: those.length === 1 ? those[0].path : path,
    bytes: those.reduce((sum, row) => sum + row.bytes, 0),
    count: those.length,
  };
  return [...rows.filter((row) => row.kind !== kind), one];
}

/** Two worktrees can have one name ("atlas" twice in Codex): each says which it is. */
export function toldApart(files: AgentFile[], beside: AgentFile[] = []): AgentFile[] {
  const many = new Map<string, number>();
  for (const { title } of files) many.set(title, (many.get(title) ?? 0) + 1);
  // One that went to the Trash keeps its longer name, and so does the one it was told apart from.
  for (const { title } of beside) {
    const base = title.split(" · ")[0];
    many.set(base, (many.get(base) ?? 0) + 1);
  }
  return files.map((file) => {
    const place = many.get(file.title)! > 1 ? worktreeOf(file.path)?.place : undefined;
    return place ? { ...file, title: `${file.title} · ${place}` } : file;
  });
}

/** The folder every path is in: Show in Finder for a line that stands for several. */
export function commonFolder(paths: string[]): string {
  const [first = "/", ...rest] = paths;
  let folder = first.slice(0, first.lastIndexOf("/"));
  while (folder && !rest.every((path) => isAtOrUnder(path, folder))) folder = folder.slice(0, folder.lastIndexOf("/"));
  return folder || "/";
}

// ---------------------------------------------------------------------------
// The words of each way (drafts for Yukun).
// ---------------------------------------------------------------------------

/** The tools whose offered files are conversations: Optimize says what stays in those words. */
export const TALKS = new Set(["codex", "claudeCode"]);
const count = (value: number, one: string, many = `${one}s`): string =>
  `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;
const upper = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
/** What a group is made of, the largest two by name; `most`: how many are named. */
function madeOf(files: AgentFile[], noun: (kind: FileKind, many: number) => string, most = 2): string {
  const kinds = new Map<FileKind, { bytes: number; many: number }>();
  for (const file of files) {
    const kind = kinds.get(file.kind) ?? { bytes: 0, many: 0 };
    kinds.set(file.kind, { bytes: kind.bytes + file.bytes, many: kind.many + (file.count ?? 1) });
  }
  const largest = [...kinds].sort((a, b) => b[1].bytes - a[1].bytes);
  return largest
    .slice(0, most)
    .map(([kind, { many }]) => noun(kind, many))
    .join(" and ");
}

export const optimizeLine = (tool: string): string =>
  TALKS.has(tool) ? "Nothing is deleted. Every conversation still opens." : "Nothing is deleted.";

const SAFE_NOUN = (kind: FileKind, many: number): string =>
  kind === "finished" ? count(many, "finished worktree") : kind === "build" ? "build output" : "caches";
export function safeLine(files: AgentFile[], toolTitle: string): string {
  const has = (kind: FileKind) => files.some((file) => file.kind === kind);
  const what = files.length ? upper(madeOf(files, SAFE_NOUN)) : "Caches";
  const finished = has("finished");
  if (finished && !has("build") && !has("cache")) return `${what}. Every commit stays on its branch.`;
  if (finished) return what.includes("worktree") ? `${what}. Commits stay.` : `${what}. Every commit stays.`;
  return has("build") ? `${what}. Made again when needed.` : `${what}. ${toolTitle} makes them again.`;
}

const YOURS_NOUN = (kind: FileKind, many: number): string =>
  kind === "worktree"
    ? count(many, "worktree")
    : kind === "pictures"
      ? "pictures in conversations"
      : kind === "archive"
        ? "archived conversations"
        : kind === "machine"
          ? "a virtual machine"
          : kind === "model"
            ? count(many, "model")
            : count(many, "picture or video", "pictures and videos");
export function yoursLine(files: AgentFile[]): string {
  if (!files.length) return "You decide.";
  const both = `${upper(madeOf(files, YOURS_NOUN))}. You decide.`;
  // "You decide" is what the line is for: it is never what gets cut.
  return lineFits(both) ? both : `${upper(madeOf(files, YOURS_NOUN, 1))} and more. You decide.`;
}

/** What stays: worktrees in use first, then the tool's own folders by name. */
export function keepLine(files: AgentFile[], parts: Array<{ title: string }>): string {
  const inUse = files.find((file) => file.kind === "inUse");
  const names = parts.map((part) => part.title).filter((title) => title !== REST);
  const said = [
    ...(inUse ? [`${count(inUse.count ?? 1, "worktree")} in use`] : []),
    ...names.slice(0, inUse ? 1 : 2).map((name, index) => (index || inUse ? lower(name) : name)),
  ];
  return said.length ? `${said.join(", ")}.` : "What it needs to run.";
}
/** Lower case inside a sentence, but never a name ("Antigravity", "MCP"). */
const lower = (title: string): string =>
  COMMON_WORDS.test(title) ? `${title[0].toLowerCase()}${title.slice(1)}` : title;
const COMMON_WORDS =
  /^(Conversations|Archived|Caches|Models|Worktrees|Plugins|Skills|Extensions|Logs|Databases|Temporary|Attachments|Pictures|Computer use|File versions|Virtual|Its own|Workspaces|Agent sessions|Chats|Projects|Working|Datasets|Runtime)/;
export const REST = "Everything else";

/** What the pane says beside one line of the file list: what it is, and what choosing it does or why it stays. */
export type FileWords = { know: string; then: { title: string; text: string } };
export function fileWords(
  file: AgentFile,
  toolTitle: string,
  /** Mint's sentence for the row, and why it cannot go now, from `disk.saved`. */
  said: { facts?: string; blocked?: string; hasBuild?: boolean } = {},
): FileWords {
  const goes = (text: string) => ({ title: "If you choose it", text });
  const stays = (text: string) => ({ title: "Why it stays", text });
  // Mint's facts of build output name the worktree again.
  const facts = file.kind === "build" ? undefined : said.facts;
  const know = facts || KNOW[file.kind](file, toolTitle);
  if (said.blocked) return { know, then: stays(said.blocked) };
  const then =
    file.kind === "cache" || file.kind === "build"
      ? goes("Deleted, not moved to the Trash.")
      : file.kind === "finished"
        ? goes("Removed. Every commit stays on its branch.")
        : file.kind === "pictures"
          ? goes("AI Conversations opens. The pictures go, the text stays.")
          : file.kind === "archive"
            ? goes("AI Conversations opens, where you can delete them.")
            : file.kind === "inUse"
              ? stays(`Locked or in use. Mint leaves ${(file.count ?? 1) === 1 ? "it" : "them"} alone.`)
              : file.kind === "part"
                ? stays(`${toolTitle} uses it.`)
                : goes(
                    said.hasBuild
                      ? "It goes to the Trash with its build output. You can put it back until you empty it."
                      : "It goes to the Trash. You can put it back until you empty it.",
                  );
  return { know, then };
}
const KNOW: Record<FileKind, (file: AgentFile, tool: string) => string> = {
  cache: (_file, tool) => `${tool} makes it again when it needs it.`,
  finished: () => "Nothing in it is only here.",
  build: () => "What a build made in a worktree. The next build makes it again.",
  worktree: (_file, tool) => `A copy of your project ${tool} worked in.`,
  inUse: (file, tool) =>
    (file.count ?? 1) === 1
      ? `A copy of your project ${tool} works in.`
      : `${file.count} copies of your projects ${tool} works in.`,
  pictures: (file) => `${count(file.count ?? 1, "conversation")} with pictures in ${file.count === 1 ? "it" : "them"}.`,
  archive: (_file, tool) => `You archived these in ${tool}.`,
  machine: (_file, tool) => `${tool} downloads it again if you need it.`,
  model: (_file, tool) => `${tool} downloads it again if you need it.`,
  media: (_file, tool) => `${tool} keeps this one.`,
  part: (file, tool) => (file.title === REST ? `Settings and everything else ${tool} keeps.` : `Part of ${tool}.`),
};

/** Whether ↵ ticks the line: Mint's own row, that Mint takes. Pictures and archives are chosen in AI Conversations. */
export const canChoose = (file: AgentFile, blocked?: string): boolean =>
  !blocked && file.id !== undefined && file.way !== "keep" && file.kind !== "pictures";
/** Lines a person acts on in AI Conversations. */
export const isTalk = (file: AgentFile, tool: string): boolean =>
  file.kind === "pictures" ||
  file.kind === "archive" ||
  (file.kind === "part" && file.title === "Conversations" && TALKS.has(tool));
