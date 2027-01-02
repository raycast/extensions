// What the commands state, worked out from Mint's answers. Pure and
// import-free like mint-visuals, so node can test it; sizes are written by the
// formatter the caller passes.

import type { ByteFormatter, FolderCard, GroupBytes, LegendRow, ResourceCard } from "./mint-visuals";
import { folderText, isScheduled, memoryText } from "./mint-care";

export const TIER_COLORS = { optimizable: "#3DDC84", safeToClean: "#62A3FF", yours: "#F5BD45", keep: "#8E8E93" };
export const PILE_COLORS = { idle: "#F5BD45", inUse: "#62A3FF", keep: "#8E8E93" };

const GIB = 1024 ** 3;

// --- Memory attribution ------------------------------------------------------

/**
 * Mint's own rule (MemoryAttribution): per-process footprints count shared
 * pages again for every process, so they are scaled by host used ÷ their sum
 * over the whole set, and never scaled up. The surface lists the whole set.
 */
export function memoryScale(rawBytes: number[], hostUsed: number | null | undefined): number {
  const raw = rawBytes.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (!hostUsed || hostUsed <= 0 || raw <= hostUsed) return 1;
  return hostUsed / raw;
}

export function attributed(rawBytes: number, scale: number): number {
  if (rawBytes <= 0) return 0;
  return scale < 1 ? Math.round(rawBytes * scale) : rawBytes;
}

// --- Status: the dropdown's cards -------------------------------------------

export type StatusJSON = {
  disk?: { totalGB?: number; freeGB?: number; scanDate?: string; reclaimableBytes?: number };
  volume?: { freeBytes?: number; totalBytes?: number };
  groups?: { optimizableBytes?: number; safeToCleanBytes?: number; yoursBytes?: number; keepBytes?: number };
};

export type CareTask = {
  taskType?: string;
  enabled?: boolean;
  scheduleFrequency?: string;
  scheduleTimeMinutes?: number;
  folderPaths?: string[];
  diskCareBucket?: string;
};

export type AutoCareJSON = {
  automationAllowed?: boolean;
  memory?: { available?: boolean; enabled?: boolean; threshold?: number };
  tasks?: CareTask[];
  folders?: Array<{ path: string; enabled?: boolean; organizeOnArrival?: boolean }>;
};

export type MemoryJSON = {
  usedBytes?: number | null;
  totalBytes?: number | null;
  piles?: { idleBytes?: number; inUseBytes?: number; keepBytes?: number };
};

/**
 * The four groups from the presentation Mint saves after a Scan
 * (disk-presentation-v1.json), folded exactly as mint-cli's DiskGroupsReader
 * and DiskDecisionGroup.canonical fold them: the numbers the menu bar's ring
 * shows. For Mint builds whose CLI does not state `groups` yet.
 */
export function groupsFromPresentation(json: unknown): StatusJSON["groups"] | undefined {
  const tree = (json as { tree?: Array<{ onDisk?: number; decisionBytes?: Record<string, number> }> } | undefined)
    ?.tree;
  if (!Array.isArray(tree) || tree.length === 0) return undefined;
  const sums = { optimizableBytes: 0, safeToCleanBytes: 0, yoursBytes: 0, keepBytes: 0 };
  const fold: Record<string, keyof typeof sums> = {
    optimizable: "optimizableBytes",
    leftovers: "safeToCleanBytes",
    rebuildable: "safeToCleanBytes",
    compressible: "yoursBytes",
    clutter: "yoursBytes",
    cleanNow: "yoursBytes",
    asNeeded: "yoursBytes",
    personal: "yoursBytes",
    appsAndFiles: "yoursBytes",
    duplicatesSimilar: "yoursBytes",
    retained: "keepBytes",
    agentConversations: "keepBytes",
  };
  for (const row of tree) {
    const decisions = row.decisionBytes ?? {};
    const keys = Object.keys(decisions);
    if (keys.length === 0) {
      sums.keepBytes += Math.max(0, row.onDisk ?? 0);
      continue;
    }
    for (const key of keys) {
      const target = fold[key];
      if (target) sums[target] += Math.max(0, decisions[key] ?? 0);
    }
  }
  return sums;
}

export function diskCard(
  status: StatusJSON,
  care: AutoCareJSON | undefined,
  format: ByteFormatter,
  getBackCard = false,
): ResourceCard | undefined {
  const total = status.volume?.totalBytes ?? (status.disk?.totalGB ?? 0) * GIB;
  const free = status.volume?.freeBytes ?? (status.disk?.freeGB ?? 0) * GIB;
  if (!(total > 0)) return undefined;
  const used = Math.max(0, total - free);
  const groups = groupBytes(status.groups);
  const legend: LegendRow[] = groups
    ? [
        { title: "Optimizable", color: TIER_COLORS.optimizable, bytes: groups.optimizable },
        { title: "Safe to clean", color: TIER_COLORS.safeToClean, bytes: groups.safeToClean },
        { title: "Yours", color: TIER_COLORS.yours, bytes: groups.yours },
        { title: "Keep", color: TIER_COLORS.keep, bytes: groups.keep },
      ]
    : [
        { title: "In use", color: TIER_COLORS.keep, bytes: used },
        { title: "Free", color: TIER_COLORS.keep, bytes: free, free: true },
      ];
  return {
    icon: "disk",
    title: "Disk",
    usage: `${format(used)} / ${format(total)}`,
    // The dropdown's centre: what can go now. When the Get back card above
    // says that, or without the groups, free space.
    center:
      groups && !getBackCard
        ? { value: format(groups.optimizable + groups.safeToClean), label: "ready" }
        : { value: format(free), label: "free" },
    legend,
    totalBytes: total,
    usedBytes: used,
    care: diskCare(care),
  };
}

export function memoryCard(
  memory: MemoryJSON | undefined,
  care: AutoCareJSON | undefined,
  format: ByteFormatter,
): ResourceCard | undefined {
  const total = memory?.totalBytes ?? 0;
  const used = memory?.usedBytes ?? 0;
  if (!(total > 0)) return undefined;
  const piles = memory?.piles;
  const legend: LegendRow[] = piles
    ? [
        { title: "Idle", color: PILE_COLORS.idle, bytes: piles.idleBytes ?? 0 },
        { title: "In use", color: PILE_COLORS.inUse, bytes: piles.inUseBytes ?? 0 },
        { title: "Keep", color: PILE_COLORS.keep, bytes: piles.keepBytes ?? 0 },
      ]
    : [
        { title: "In use", color: PILE_COLORS.inUse, bytes: used },
        { title: "Free", color: PILE_COLORS.keep, bytes: Math.max(0, total - used), free: true },
      ];
  return {
    icon: "memory",
    title: "Memory",
    usage: `${format(used)} / ${format(total)}`,
    center: piles
      ? { value: format(piles.idleBytes ?? 0), label: "idle" }
      : { value: format(Math.max(0, total - used)), label: "free" },
    legend,
    totalBytes: total,
    usedBytes: used,
    care: memoryCare(care),
  };
}

function groupBytes(groups: StatusJSON["groups"]): GroupBytes | undefined {
  if (!groups) return undefined;
  return {
    optimizable: groups.optimizableBytes ?? 0,
    safeToClean: groups.safeToCleanBytes ?? 0,
    yours: groups.yoursBytes ?? 0,
    keep: groups.keepBytes ?? 0,
  };
}

/**
 * Home's Auto Care line for Disk (MoonlitHomeView.careFallback, Mint 1.1.2):
 * "Hourly when idle" while any bucket's plan is on. Every plan is hourly from
 * 1.1.2; an older Mint's daily plan reads "Daily when idle".
 */
export function diskCare(care: AutoCareJSON | undefined): string {
  if (!care) return "…";
  if (care.automationAllowed === false) return "Locked";
  const on = (care.tasks ?? []).filter((task) => isScheduled(task));
  if (!on.length) return "Off";
  return on.some((task) => task.scheduleFrequency === "hourly") ? "Hourly when idle" : "Daily when idle";
}

export function memoryCare(care: AutoCareJSON | undefined): string {
  return memoryText(care);
}

export function folderCare(path: string, care: AutoCareJSON | undefined): string {
  return folderText(path, care);
}

export function folderStatus(toSort: number | undefined): string {
  if (toSort === undefined) return "…";
  return toSort === 0 ? "Tidy" : `${toSort.toLocaleString("en-US")} to sort`;
}

/**
 * What an Organize folder row counts and offers (round 15, VM walk 6 A1: about 5 s after Organize, Desktop read
 * "14 to sort" and offered ↵ Organize Desktop again, the count of the preview from before the run, while Mint looked
 * again). Through a run, the plan on screen; after one, only a preview Mint answered since (`spent` is the one the run
 * used, and the opening's last count is spent too); until then nothing, and the row says Mint is looking.
 */
export function organizeCount<T extends { filesMoved: number }>(input: {
  plan?: T;
  preview?: T;
  spent?: T;
  saved?: number;
}): { result?: T; toSort?: number } {
  const ran = input.spent !== undefined;
  const fresh = input.preview !== undefined && input.preview !== input.spent ? input.preview : undefined;
  const result = input.plan ?? fresh;
  return { result, toSort: result?.filesMoved ?? (ran ? undefined : input.saved) };
}

/**
 * The preview ↵ may organize by: Mint's answer to the last question. While it is asked again, or when that failed, the
 * one before only stays on screen (Raycast's review of #36375). Nor the one a run already used (`spent`).
 */
export function actablePreview<T>(
  read: { data?: { result: T }; error?: Error; isLoading: boolean },
  spent?: T,
): T | undefined {
  if (read.isLoading || read.error) return undefined;
  return read.data?.result === spent ? undefined : read.data?.result;
}

/**
 * The Files section's count over every folder (round 15, VM walk 6: "0 to sort" for about 45 s while Mint's dry runs
 * were on their way): "…" while a folder's count is on its way, as its row says; "—" when one ended without an answer;
 * the sum once every folder's is known. A folder not yet counted never counts as 0. None for no folders.
 */
export function filesToSort(folders: Array<{ toSort?: number; failed?: boolean }>): string | undefined {
  if (!folders.length) return undefined;
  if (folders.some((folder) => folder.toSort === undefined && !folder.failed)) return "…";
  if (folders.some((folder) => folder.toSort === undefined)) return "—";
  return `${folders.reduce((sum, folder) => sum + (folder.toSort ?? 0), 0).toLocaleString("en-US")} to sort`;
}

// --- Mac Status: where each read is, and what a row says when one ends without an answer ------------------------

/** One of Mac Status's reads, as Raycast's usePromise reports it. */
export type StatusRead<T> = { data?: T; error?: Error; isLoading: boolean };
export type ReadPhase = "answered" | "asking" | "failed";

/**
 * Where a read is: answered (a kept answer counts, as it is drawn at once), still asking (a retry too), or ended with
 * no answer at all. A read that failed used to leave its rows on "…" for good (VM walk 12-03 V-F1).
 */
export function readPhase<T>(read: StatusRead<T>): ReadPhase {
  if (read.data !== undefined) return "answered";
  if (read.isLoading || !read.error) return "asking";
  return "failed";
}

/** A figure or Auto Care tag with no answer: "…" while Mint is asked, "—" once the read ended without one. */
export function waitingText(phase: ReadPhase): string {
  return phase === "failed" ? "—" : "…";
}

/**
 * Mac Status's words when a read ends without an answer (drafts for Yukun, but `busy`, approved 2026-11-13). Every phrase
 * about something that did not work, here and on the other pages, names the thing and how it stands now, never what Mint
 * or the Mac cannot do (Yukun, 2027-01-01: "不要破坏信任"). Mint's own reason and the next step stand under it.
 */
export const STATUS_WORDS = {
  /** mint-cli's own words when it could not finish checking Mint (`couldNotCheckMessage`) and MintBusy's. */
  busy: "Your Mac is busy right now. Try again in a moment.",
  /** Organize a Folder's and Free Memory's titles for the same failure. */
  folders: "Folders not loaded yet",
  memory: "Memory not loaded yet",
  /** Mint Insights: its Auto Care rows, and what the AI tools added. */
  care: "Auto Care not loaded yet",
  agents: "Not measured yet",
  /** While a first look goes on by itself (Yukun, 2027-01-01: "就 still measuring 就行了"). */
  still: "Still measuring…",
  /** The detail's last line, beside its key, in place of ⌘⇧A, which needs Mint's answer. */
  tryAgain: "Try again",
};

/** The heading when Mint did not finish what was asked, with Mint's own words under it (Get Back Space, Free Disk). */
export const COULD_NOT_FINISH = "Not finished";

/** Under "Still measuring…", when the AI tools' first look takes longer than a moment. */
export const STILL_MEASURING = "Adding up what your AI tools keep. The first time can take a few minutes.";

/**
 * What stands in for a section's rows when its read ended without an answer: a title and the sentence under it. A read
 * that ran out of time says the Mac is busy; one Mint refused says Mint's own words. Undefined while it is asked or
 * once it answered.
 */
export function statusPlaceholder<T>(
  what: "folders" | "memory" | "care" | "agents",
  read: StatusRead<T>,
  timedOut: boolean,
): { title: string; text: string } | undefined {
  if (readPhase(read) !== "failed") return undefined;
  const said = read.error?.message?.trim();
  return { title: STATUS_WORDS[what], text: timedOut || !said ? STATUS_WORDS.busy : said };
}

/** Mac Status's Files rows: the folders Mint manages and organizes, from the autocare.list answer. */
export function statusFolders(care: AutoCareJSON | undefined): NonNullable<AutoCareJSON["folders"]> | undefined {
  return care?.folders?.filter((folder) => folder.enabled !== false);
}

export function folderCards(
  folders: Array<{ path: string; toSort?: number }>,
  care: AutoCareJSON | undefined,
): FolderCard[] {
  return folders.map((folder) => ({
    name: folder.path.split("/").filter(Boolean).pop() ?? folder.path,
    status: folderStatus(folder.toSort),
    care: folderCare(folder.path, care),
  }));
}

// --- Optimize sources, as the app's chips name them (OptimizableOwner) ---

/** Each AI tool's storage roots under the home folder (AIWorkspaceTool.relativeRoots). */
export const AGENT_ROOTS: Array<[string, string[]]> = [
  [
    "codex",
    [
      ".codex",
      "Library/Application Support/Codex",
      "Library/Application Support/com.openai.codex",
      "Library/Caches/Codex",
      "Library/Caches/com.openai.codex",
    ],
  ],
  ["claudeCode", [".claude", "Library/Caches/claude-cli-nodejs"]],
  [
    "claudeDesktop",
    [
      "Library/Application Support/Claude",
      "Library/Caches/com.anthropic.claudefordesktop",
      "Library/Caches/com.anthropic.claudefordesktop.ShipIt",
    ],
  ],
  ["cursor", [".cursor", "Library/Application Support/Cursor", "Library/Caches/cursor-compile-cache"]],
  ["geminiCLI", [".gemini"]],
  ["copilotCLI", [".copilot"]],
  ["windsurf", [".codeium", "Library/Application Support/Windsurf"]],
  [
    "vsCodeAIExtensions",
    [
      "Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev",
      "Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline",
      "Library/Application Support/Code/User/globalStorage/kilocode.kilo-code",
      "Library/Application Support/Code/User/globalStorage/github.copilot-chat",
      "Library/Application Support/Code/User/globalStorage/anthropic.claude-code",
    ],
  ],
  ["chatGPTDesktop", ["Library/Containers/com.openai.chat", "Library/Application Support/com.openai.chat"]],
  ["kiro", [".kiro"]],
  ["openCode", [".local/share/opencode"]],
  ["continueDev", [".continue"]],
  ["kimiCode", [".kimi-code", ".kimi-work"]],
  ["goose", [".config/goose", ".local/share/goose"]],
  ["ollama", [".ollama"]],
  ["lmStudio", [".lmstudio", ".cache/lm-studio"]],
  ["huggingFace", [".cache/huggingface"]],
];

const AGENT_TITLES: Record<string, string> = {
  codex: "Codex",
  claudeCode: "Claude",
  claudeDesktop: "Claude",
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
  huggingFace: "Hugging Face cache",
};

/**
 * The source a path belongs to, keyed as the app's snapshot keys it
 * ("agent:codex", "files", "apps", "tmp"). Claude Desktop joins Claude Code,
 * as the app's chips group them (filterOwner).
 */
export function sourceOf(path: string, home: string): string {
  const agent = agentOf(path, home);
  if (agent) return displaySource(`agent:${agent}`);
  if (path.startsWith("/private/tmp/") || path.startsWith("/tmp/")) return "tmp";
  return path.startsWith(`${home}/Library/`) ? "apps" : "files";
}

/** The AI tool whose storage a path is in, by its own key (Claude Desktop is not joined to Claude Code here). */
export function agentOf(path: string, home: string): string | undefined {
  let best: [number, string] | undefined;
  for (const [tool, roots] of AGENT_ROOTS) {
    for (const root of roots) {
      const prefix = `${home}/${root}/`;
      if (path.startsWith(prefix) && (!best || prefix.length > best[0])) best = [prefix.length, tool];
    }
  }
  return best?.[1];
}

export function displaySource(key: string): string {
  return key === "agent:claudeDesktop" ? "agent:claudeCode" : key;
}

export function sourceTitle(key: string): string {
  if (key.startsWith("agent:")) return AGENT_TITLES[key.slice(6)] ?? key.slice(6);
  return key === "files" ? "Files" : key === "apps" ? "Apps & data" : key === "tmp" ? "Temporary files" : key;
}

/** The AI agents lead, then the person's files, app data, temporary files. */
export function sourceOrder(key: string): number {
  return key.startsWith("agent:") ? 0 : key === "files" ? 1 : key === "apps" ? 2 : 3;
}

// ---------------------------------------------------------------------------
// Disk growth, from the history Mint writes after each whole-disk map
// (volume-atlas-history.jsonl): what grew most over a window.
// ---------------------------------------------------------------------------

export type AtlasHistoryLine = {
  date: string;
  usedBytes?: number;
  sources?: Record<string, number>;
  categories?: Record<string, number>;
  vendors?: Record<string, number>;
};

export type GrowthView = "sources" | "categories" | "vendors";

export type Grower = {
  key: string;
  title: string;
  now: number;
  /** Change over the window; undefined when it was not recorded at the window's start. */
  change?: number;
  series: Array<{ at: number; bytes: number | null }>;
};

const CATEGORY_TITLES: Record<string, string> = {
  system: "macOS & system",
  apps: "Applications",
  appData: "App data",
  aiAgents: "AI agents",
  developer: "Developer",
  yourFiles: "Your files",
  trash: "Trash",
  other: "Other",
};

const VENDOR_TITLES: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  cursor: "Cursor",
  "other-ai": "Other AI tools",
};

export function parseAtlasHistory(text: string): AtlasHistoryLine[] {
  return text
    .split("\n")
    .map((line) => {
      try {
        return JSON.parse(line) as AtlasHistoryLine;
      } catch {
        return undefined;
      }
    })
    .filter((line): line is AtlasHistoryLine => Boolean(line?.date) && !Number.isNaN(Date.parse(line!.date)))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/** The newest line at least `days` older than the last one, else the oldest. */
export function windowStartIndex(lines: AtlasHistoryLine[], days: number): number {
  if (lines.length < 2) return 0;
  const cutoff = Date.parse(lines[lines.length - 1].date) - days * 86_400_000;
  let index = 0;
  for (let i = 0; i < lines.length - 1; i += 1) if (Date.parse(lines[i].date) <= cutoff) index = i;
  return index;
}

/**
 * Every entry of a view with its size now and its change since the window's
 * start, largest growth first. Mint records only the largest sources, so an
 * entry missing at the start has no change to state rather than a change from zero.
 */
export function growers(lines: AtlasHistoryLine[], view: GrowthView, days: number): Grower[] {
  if (!lines.length) return [];
  const last = lines[lines.length - 1];
  const start = lines[windowStartIndex(lines, days)];
  const table = (line: AtlasHistoryLine) => line[view] ?? {};
  const rows = Object.entries(table(last)).map(([key, now]) => {
    const before = table(start)[key];
    return {
      key,
      title:
        view === "categories" ? (CATEGORY_TITLES[key] ?? key) : view === "vendors" ? (VENDOR_TITLES[key] ?? key) : key,
      now,
      change: lines.length > 1 && typeof before === "number" ? now - before : undefined,
      series: lines.map((line) => ({ at: Date.parse(line.date), bytes: table(line)[key] ?? null })),
    };
  });
  return rows.sort(
    (a, b) =>
      (a.change === undefined ? 1 : 0) - (b.change === undefined ? 1 : 0) || (b.change ?? b.now) - (a.change ?? a.now),
  );
}

export function usedSeries(lines: AtlasHistoryLine[]): Array<{ at: number; bytes: number | null }> {
  return lines.map((line) => ({ at: Date.parse(line.date), bytes: line.usedBytes ?? null }));
}
