import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Shape of one row returned by `orca terminal list --json`. */
export type OrcaTerminal = {
  handle: string;
  worktreePath: string;
  worktreeId: string;
  branch?: string;
  /** Orca leaves this null on a pane it has not titled yet. */
  title?: string | null;
  connected: boolean;
  orphaned?: boolean;
  lastOutputAt: number | null;
  preview?: string;
  executionHostId?: string;
  tabId?: string;
  leafId?: string;
  /** Present only when Orca recognises the pane as an agent rather than a plain shell. */
  agentIdentity?: string;
};

/** One entry of `worktrees[].agents[]` from `orca worktree ps --json`. */
export type OrcaAgent = {
  paneKey: string;
  /** For a terminal agent this is the terminal handle. */
  address?: string;
  /** What `orca agent read` takes. A terminal agent has none until it first reports to Orca. */
  orcaSessionId?: string;
  state: string;
  agentType?: string;
  /** Orca sends an explicit null when the agent is not sitting in a tool. */
  toolName?: string | null;
  stateStartedAt?: number;
  /** The last thing the user asked this agent, truncated by Orca. */
  prompt?: string | null;
  lastAssistantMessage?: string | null;
  /** The names Orca may give the agent; a chat has no pane title to fall back on. */
  conversationName?: string | null;
  displayName?: string | null;
  taskTitle?: string | null;
  updatedAt?: number;
  /** How Orca shows the agent in its sidebar. */
  activity?: {
    /** This agent's own unread dot, where the worktree's covers all its panes. */
    unread?: boolean | null;
    title?: string | null;
  };
};

export type OrcaWorktree = {
  path: string;
  worktreeId?: string;
  branch?: string;
  /** Orca's unread dot. It marks the whole worktree, not one pane in it. */
  unread?: boolean | null;
  /** The bot it belongs to: its home folder, or a worktree the bot created or took over. */
  bot?: string | null;
  /** Set only on the bot's home folder, where its own chats live. */
  botHome?: boolean | null;
  agents?: OrcaAgent[];
};

/** A terminal joined with whatever Orca knows about the agent driving it. */
export type AgentRow = OrcaTerminal & {
  state?: string;
  toolName?: string | null;
  stateStartedAt?: number;
  prompt?: string | null;
  lastAssistantMessage?: string | null;
  /** Orca still shows its worktree as unread. */
  unread?: boolean;
  /** The agent's conversation, readable with `orca agent read`. */
  orcaSessionId?: string;
  /**
   * An Orca chat: an agent with no terminal pane. Its handle is the agent's
   * `orca_session_id:` address, which `orca terminal switch` does not take.
   */
  chat?: true;
  /** The bot whose home the chat is in, by the name `orca bot` commands take. */
  bot?: string;
};

/** An agent that finished and has not been looked at since. */
export function isUnseen(row: AgentRow): boolean {
  return row.state === "done" && row.unread === true;
}

/**
 * Orca's CLI marks a whole worktree as read, which is where a terminal row's
 * dot comes from. A chat has a dot of its own that no command clears: marking
 * its worktree would leave the chat unread and clear its neighbours instead.
 */
export function canMarkAsRead(row: AgentRow): boolean {
  return row.unread === true && !row.chat;
}

/**
 * The Orca command that shows a row's agent, or null when there is none. A
 * chat has no pane to switch to, so its worktree is opened instead. A bot's
 * chat lives in a folder workspace, which `worktree activate` refuses, but
 * `bot chats open` shows the chat itself.
 */
export function focusArgs(row: AgentRow): string[] | null {
  if (!row.chat)
    return ["terminal", "switch", "--terminal", row.handle, "--json"];
  if (row.bot && row.orcaSessionId)
    return [
      "bot",
      "chats",
      "open",
      row.orcaSessionId,
      "--bot",
      row.bot,
      "--focus",
      "--json",
    ];
  if (row.worktreeId.startsWith("folder:")) return null;
  return [
    "worktree",
    "activate",
    "--worktree",
    `id:${row.worktreeId}`,
    "--json",
  ];
}

/** Which agents the list shows. The dropdown in the list switches it. */
export type StatusFilter = "waiting" | "stopped" | "all";

/**
 * What the background command writes in the root search. Independent of the
 * list's own filter: this one is a preference, that one is a dropdown.
 */
export type SummaryMode = "sessions" | "counts";

/** How the list groups its rows below the waiting ones. */
export type GroupBy = "project" | "status";

/** Which kind of pane the list shows. */
export type AgentFilter = "all-agents" | "claude" | "codex" | "everything";

/** Orca keys panes as `tabId:leafId`; that is what `worktree ps` reports as paneKey. */
function paneKey(terminal: OrcaTerminal): string {
  return `${terminal.tabId ?? ""}:${terminal.leafId ?? ""}`;
}

export function mergeAgents(
  terminals: OrcaTerminal[],
  worktrees: OrcaWorktree[],
): AgentRow[] {
  const agents = new Map<string, OrcaAgent>();
  const sessions = new Map<string, string>();
  const unread = new Set<string>();
  for (const worktree of worktrees) {
    if (worktree.unread) unread.add(worktree.path);
    for (const agent of worktree.agents ?? []) {
      agents.set(agent.paneKey, agent);
      if (agent.address && agent.orcaSessionId) {
        sessions.set(agent.address, agent.orcaSessionId);
      }
    }
  }

  const terminalRows = terminals.map((terminal) => {
    const agent = agents.get(paneKey(terminal));
    const flagged = unread.has(terminal.worktreePath);
    // A pane Orca restored is listed under a `pty:` tab and leaf id, so its
    // paneKey finds nothing (Orca keeps the real one in `recordedPaneKey`). The
    // agent's address is still the terminal handle, and that finds the session.
    const orcaSessionId = agent?.orcaSessionId ?? sessions.get(terminal.handle);
    const session = orcaSessionId ? { orcaSessionId } : {};
    if (!agent) return { ...terminal, unread: flagged, ...session };
    return {
      ...terminal,
      ...session,
      unread: flagged,
      state: agent.state,
      toolName: agent.toolName,
      stateStartedAt: agent.stateStartedAt,
      prompt: agent.prompt,
      lastAssistantMessage: agent.lastAssistantMessage,
    };
  });

  // An agent no terminal claims, by pane key or by handle, is an Orca chat:
  // `terminal list` never reports it, so without its own row it is not listed.
  const paneKeys = new Set(terminals.map(paneKey));
  const handles = new Set(terminals.map((terminal) => terminal.handle));
  const chatRows: AgentRow[] = worktrees.flatMap((worktree) =>
    (worktree.agents ?? [])
      .filter(
        (agent) =>
          !paneKeys.has(agent.paneKey) &&
          !(agent.address && handles.has(agent.address)),
      )
      .map((agent) => chatRow(agent, worktree)),
  );

  return [...terminalRows, ...chatRows];
}

/** A row for an agent that runs in an Orca chat, filled from the agent and its worktree. */
function chatRow(agent: OrcaAgent, worktree: OrcaWorktree): AgentRow {
  const session = agent.orcaSessionId
    ? { orcaSessionId: agent.orcaSessionId }
    : {};
  return {
    chat: true,
    ...(worktree.botHome && worktree.bot ? { bot: worktree.bot } : {}),
    handle: agent.address ?? agent.paneKey,
    worktreePath: worktree.path,
    worktreeId: worktree.worktreeId ?? "",
    branch: worktree.branch,
    title:
      agent.conversationName ||
      agent.displayName ||
      agent.taskTitle ||
      agent.activity?.title ||
      null,
    connected: true,
    lastOutputAt: agent.updatedAt ?? agent.stateStartedAt ?? null,
    agentIdentity: agent.agentType,
    ...session,
    // A chat has its own unread dot; the worktree's covers every agent in it.
    unread: agent.activity?.unread ?? worktree.unread === true,
    state: agent.state,
    toolName: agent.toolName,
    stateStartedAt: agent.stateStartedAt,
    prompt: agent.prompt,
    lastAssistantMessage: agent.lastAssistantMessage,
  };
}

export function filterRows(
  rows: AgentRow[],
  status: StatusFilter,
  agent: AgentFilter,
): AgentRow[] {
  return rows.filter((row) => {
    if (agent === "claude" || agent === "codex") {
      if (row.agentIdentity !== agent) return false;
    } else if (agent === "all-agents" && !row.agentIdentity) {
      return false;
    }

    if (status === "waiting") return row.state === "waiting";
    if (status === "stopped")
      return row.state === "waiting" || row.state === "done";
    return true;
  });
}

/**
 * A project section groups one worktree's panes; every other kind gathers one
 * state from all projects, so its rows have to name their project.
 */
export type Section = {
  kind: "waiting" | "unseen" | "working" | "finished" | "other" | "project";
  key: string;
  items: AgentRow[];
};

/** The last path segment — what Orca shows as the project. */
function folderName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

/** Enough of the path to tell two projects of the same name apart. */
function qualifiedName(path: string): string {
  return path.split("/").filter(Boolean).slice(-2).join("/");
}

/**
 * Orca groups panes by worktree, and the last path segment is what the app
 * shows as the project. This names projects by that folder, adding the parent
 * only for folders that two of the given projects share: /team-a/app and
 * /team-b/app are two projects, and every place that names them — section,
 * waiting row, subtitle — has to say so.
 */
export function projectNamer(
  rows: { worktreePath: string }[],
): (row: { worktreePath: string }) => string {
  const names = [...new Set(rows.map((row) => row.worktreePath))].map(
    folderName,
  );
  const ambiguous = new Set(
    names.filter((name, index) => names.indexOf(name) !== index),
  );
  return ({ worktreePath }) =>
    ambiguous.has(folderName(worktreePath))
      ? qualifiedName(worktreePath)
      : folderName(worktreePath);
}

const recency = (row: AgentRow) => row.lastOutputAt ?? 0;
const finishedAt = (row: AgentRow) => row.stateStartedAt ?? 0;

/** Drops the sections that came out empty. */
function nonEmpty(sections: Section[]): Section[] {
  return sections.filter((section) => section.items.length > 0);
}

/**
 * Waiting agents lead either way, and the ones that finished unseen follow:
 * both sit there until you look. Below them the list goes by project, or by
 * state when grouped by status.
 */
export function buildSections(
  rows: AgentRow[],
  groupBy: GroupBy = "project",
): Section[] {
  const waiting = rows.filter((row) => row.state === "waiting");
  const unseen = rows.filter(isUnseen);
  const rest = rows.filter((row) => row.state !== "waiting" && !isUnseen(row));

  const sections: Section[] = [
    {
      kind: "waiting",
      key: "waiting",
      // The one that has been blocked longest is the one most likely forgotten.
      items: [...waiting].sort((a, b) => finishedAt(a) - finishedAt(b)),
    },
    {
      kind: "unseen",
      key: "unseen",
      items: [...unseen].sort((a, b) => finishedAt(b) - finishedAt(a)),
    },
  ];

  if (groupBy === "status") {
    const working = rest.filter((row) => row.state === "working");
    const finished = rest.filter((row) => row.state === "done");
    const other = rest.filter(
      (row) => row.state !== "working" && row.state !== "done",
    );
    return nonEmpty([
      ...sections,
      {
        kind: "working",
        key: "working",
        items: [...working].sort((a, b) => recency(b) - recency(a)),
      },
      {
        kind: "finished",
        key: "finished",
        items: [...finished].sort((a, b) => finishedAt(b) - finishedAt(a)),
      },
      {
        kind: "other",
        key: "other",
        items: [...other].sort((a, b) => recency(b) - recency(a)),
      },
    ]);
  }

  // Keyed by path, not by name: /team-a/app and /team-b/app are two projects
  // that happen to share a folder name.
  const byPath = new Map<string, AgentRow[]>();
  for (const row of rest) {
    byPath.set(row.worktreePath, [
      ...(byPath.get(row.worktreePath) ?? []),
      row,
    ]);
  }

  // Over every row, waiting ones included, so a header matches the label the
  // same project gets in the waiting section.
  const projectOf = projectNamer(rows);

  const projects: Section[] = [...byPath.values()]
    .map((items) => ({
      kind: "project" as const,
      key: projectOf(items[0]),
      items: [...items].sort((a, b) => recency(b) - recency(a)),
    }))
    .sort((a, b) => recency(b.items[0]) - recency(a.items[0]));

  return [...nonEmpty(sections), ...projects];
}

/** What needs you, in the list's order: blocked agents, then the ones that finished unseen. */
export function attentionRows(rows: AgentRow[]): AgentRow[] {
  return buildSections(rows)
    .filter(({ kind }) => kind === "waiting" || kind === "unseen")
    .flatMap(({ items }) => items);
}

/** Orca prefixes pane titles with a status glyph; it is noise outside the app. */
export function cleanTitle(title?: string | null): string {
  return (title ?? "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(claude|codex|cursor|opencode)\s*:\s*/i, "")
    .trim();
}

/**
 * Orca names a pane from its first prompt, but gives up on things like a bare
 * slash command and leaves the agent's own name behind. Those titles say
 * nothing, so the prompt is a better label.
 */
function isGeneratedTitle(
  title: string | null | undefined,
  agent?: string,
): boolean {
  const clean = cleanTitle(title).toLowerCase();
  if (clean.length === 0) return true;
  if (!agent) return false;
  return clean === agent || clean === `${agent} code`;
}

/** URLs eat the whole line; their tail is what identifies the task. */
function shortenUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/g, (url) => {
    const parts = url.split("?")[0].split("/").filter(Boolean);
    return parts.slice(-2).join("/");
  });
}

/** What to show as the row's title: Orca's own label, or the prompt behind it. */
export function sessionTitle(
  row: {
    title?: string | null;
    agentIdentity?: string;
    prompt?: string | null;
  },
  maxLength = 60,
): string {
  const label = pickLabel(row);

  // The ellipsis counts towards the limit, so a caller's budget holds exactly.
  return label.length > maxLength
    ? `${label.slice(0, maxLength - 1).trimEnd()}…`
    : label;
}

function pickLabel(row: {
  title?: string | null;
  agentIdentity?: string;
  prompt?: string | null;
}): string {
  if (!isGeneratedTitle(row.title, row.agentIdentity))
    return cleanTitle(row.title);

  const prompt = row.prompt?.split("\n").find((line) => line.trim().length > 0);
  // A pane with no title, no prompt and no agent is still a row to show.
  if (!prompt) return cleanTitle(row.title) || row.agentIdentity || "Terminal";

  return shortenUrls(prompt).replace(/\s+/g, " ").trim();
}

/**
 * A row's title with its project in front — for rows outside a project section
 * when the details pane hides the subtitle that otherwise carries the project.
 */
export function sessionLabel(
  row: Parameters<typeof sessionTitle>[0],
  project?: string,
): string {
  const title = sessionTitle(row);
  return project ? `${project}: ${title}` : title;
}

/** Blocked longest first — the same order the list uses. */
function waitingFirst(rows: AgentRow[]): AgentRow[] {
  return rows
    .filter((row) => row.state === "waiting")
    .sort((a, b) => (a.stateStartedAt ?? 0) - (b.stateStartedAt ?? 0));
}

/** "❓ a · ❓ b" when the whole list fits, otherwise nothing. */
function joinWithin(labels: string[], maxLength: number): string | null {
  const line = labels.map((label) => `❓ ${label}`).join(" · ");
  return line.length <= maxLength ? line : null;
}

/** As much of the list as fits, with the remainder counted: "❓ checkout +2". */
function joinTruncated(labels: string[], maxLength: number): string | null {
  for (let kept = labels.length - 1; kept > 0; kept--) {
    const line = `${labels
      .slice(0, kept)
      .map((label) => `❓ ${label}`)
      .join(" · ")} +${labels.length - kept}`;
    if (line.length <= maxLength) return line;
  }
  return null;
}

/**
 * Subtitle for the root search entry. Returns null when there is nothing to
 * report, so the command falls back to its manifest subtitle instead of
 * showing a stale count.
 *
 * In "sessions" mode it lists the blocked sessions by name; when they outgrow
 * the row it degrades to project names, and then to a count, so the line always
 * says at least where to look. With nobody blocked it reports the counts.
 */
export function summarize(
  rows: AgentRow[],
  mode: SummaryMode,
  maxLength = 55,
): string | null {
  const waiting = waitingFirst(rows);

  // With nobody blocked the sessions line would be empty; the counts still
  // say what is going on.
  if (mode === "sessions" && waiting.length > 0) {
    // The project stays whatever happens: it is what tells two panes apart.
    const projectOf = projectNamer(waiting);
    const entries = waiting.map((row) => ({ row, project: projectOf(row) }));
    const label = (project: string, title: string) => `${project}: ${title}`;

    const full = joinWithin(
      entries.map((entry) => label(entry.project, sessionTitle(entry.row))),
      maxLength,
    );
    if (full) return full;

    // "❓ " and ": " per entry, " · " between them — the rest is for the names.
    const overhead =
      entries.reduce((sum, entry) => sum + 4 + entry.project.length, 0) +
      (entries.length - 1) * 3;
    const budget = Math.floor((maxLength - overhead) / entries.length);
    if (budget > 6) {
      const trimmed = joinWithin(
        entries.map((entry) =>
          label(entry.project, sessionTitle(entry.row, budget)),
        ),
        maxLength,
      );
      if (trimmed) return trimmed;
    }

    const names = [...new Set(waiting.map(projectOf))];
    return (
      joinWithin(names, maxLength) ??
      joinTruncated(names, maxLength) ??
      `❓ ${waiting.length} waiting`
    );
  }

  const working = rows.filter((row) => row.state === "working").length;
  // Only the unseen ones: a finished agent already looked at is no news.
  const done = rows.filter(isUnseen).length;
  const parts: string[] = [];
  if (waiting.length > 0) parts.push(`${waiting.length} waiting`);
  if (working > 0) parts.push(`${working} working`);
  if (done > 0) parts.push(`${done} done`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

type OrcaEnvelope<T> = {
  ok: boolean;
  result?: T;
  error?: { code?: string; message?: string };
};

/**
 * The oldest Orca whose CLI has every command and flag this extension calls.
 * `bot list` arrived in 1.4.265, `agent list/show/read` in 1.4.262.
 */
export const MIN_ORCA_VERSION = "1.4.265";

/**
 * Orca rejects a command or flag it does not know in so many words, and that
 * only happens when the app is older than this extension.
 */
function failure(message?: string): Error {
  if (message && /^Unknown (command|flag)\b/.test(message)) {
    return new Error(
      `Your Orca is too old for this. Update Orca to ${MIN_ORCA_VERSION} or later.`,
    );
  }
  return new Error(message ?? "Orca returned an unsuccessful response");
}

/** Every Orca command answers with the same envelope; unwrap it or throw what it reported. */
export function unwrap<T>(stdout: string): T | undefined {
  const envelope = JSON.parse(stdout) as OrcaEnvelope<T>;
  if (!envelope.ok) throw failure(envelope.error?.message);
  return envelope.result;
}

/**
 * What a failed CLI call should say. execFile rejects on a non-zero exit before
 * the envelope is read, and its own message is the whole command line — the
 * prompt included.
 */
export function orcaError(error: unknown): Error {
  const { code, signal, path, stdout, stderr, message } = error as {
    code?: number | string | null;
    signal?: string | null;
    path?: string;
    stdout?: string;
    stderr?: string;
    message?: string;
  };

  if (code === "ENOENT") {
    return new Error(
      `No Orca CLI at ${path}. Install Orca, or fix the Orca CLI Path preference.`,
    );
  }

  try {
    const envelope = JSON.parse(stdout ?? "") as OrcaEnvelope<unknown>;
    if (envelope.ok === false) return failure(envelope.error?.message);
  } catch {
    // Not Orca's envelope: fall through to whatever the process printed.
  }

  if (stderr?.trim()) return new Error(stderr.trim());
  if (signal) return new Error(`Orca CLI was stopped by ${signal}`);
  if (typeof code === "number") {
    return new Error(`Orca CLI exited with code ${code}`);
  }
  // "Command failed: …" is the command line, prompt and all.
  return new Error(
    message && !message.startsWith("Command failed")
      ? message
      : "Orca CLI failed",
  );
}

const execFileAsync = promisify(execFile);

/** Orca did not answer before the timeout. What it was asked may still happen. */
export class OrcaTimeoutError extends Error {
  constructor() {
    super("Orca did not answer in time");
    this.name = "OrcaTimeoutError";
  }
}

/** What a call may need beyond Node's defaults: a limit on how long it waits, and on how much it reads. */
export type ExecOptions = { timeout?: number; maxBuffer?: number };

/**
 * For the calls that wait on an agent, a launch or the search index: they must
 * not hang the view, and a conversation or a page of hits can outgrow the 1 MB
 * Node reads by default.
 */
export const SLOW_CALL: ExecOptions = {
  timeout: 15_000,
  maxBuffer: 10 * 1024 * 1024,
};

/** Runs the Orca CLI, failing with what Orca said rather than the raw command line. */
export async function execOrca(
  orcaPath: string,
  args: string[],
  options: ExecOptions = {},
): Promise<{ stdout: string }> {
  try {
    return await execFileAsync(orcaPath, args, options);
  } catch (error) {
    // Node kills the process when the timeout runs out, and only then.
    if (options.timeout && (error as { killed?: boolean }).killed) {
      throw new OrcaTimeoutError();
    }
    throw orcaError(error);
  }
}

/** Brings the Orca app to the front. */
export async function openOrca(): Promise<void> {
  await execFileAsync("/usr/bin/open", ["-b", "com.stablyai.orca"]);
}

/** Runs one Orca CLI command and unwraps its envelope. */
async function run<T>(
  orcaPath: string,
  args: string[],
  exec: (path: string, args: string[]) => Promise<{ stdout: string }>,
): Promise<T | undefined> {
  const { stdout } = await exec(orcaPath, args);
  return unwrap<T>(stdout);
}

/** Runs one Orca CLI command, `--json` included in `args`, and returns what its envelope carries. */
export function callOrca<T>(
  orcaPath: string,
  args: string[],
  options?: ExecOptions,
): Promise<T | undefined> {
  return run<T>(orcaPath, args, (path, argv) => execOrca(path, argv, options));
}

/**
 * Asks Orca for its live terminals and for what each agent is doing, then joins them.
 * `terminal list` alone never reports agent state, so both calls are required.
 */
export async function loadAgents(
  orcaPath: string,
  exec: (path: string, args: string[]) => Promise<{ stdout: string }>,
): Promise<AgentRow[]> {
  const requests = [
    run<{ terminals: OrcaTerminal[] }>(
      orcaPath,
      ["terminal", "list", "--limit", "100", "--json"],
      exec,
    ),
    run<{ worktrees: OrcaWorktree[] }>(
      orcaPath,
      ["worktree", "ps", "--json"],
      exec,
    ),
  ] as const;
  const [terminals, worktrees] = await Promise.all(requests).catch(
    async (error: unknown) => {
      // A background command can unload as soon as it returns. Let the other CLI call finish first.
      await Promise.allSettled(requests);
      throw error;
    },
  );

  return mergeAgents(terminals?.terminals ?? [], worktrees?.worktrees ?? []);
}
