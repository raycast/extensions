export type State = "blocked" | "error" | "working" | "done";
export type Status = {
  state: State;
  kind?: string;
  progress?: number;
  app?: string;
  msg?: string;
  /** When the program last reported, which is also each time its progress or message changed */
  updated?: string;
  /** The pane the status is from */
  block: string;
};
export type Tab = {
  id: string;
  name: string;
  program?: string;
  /** The program's executable, for the icon of a Mac app */
  path?: string;
  cwd?: string;
  home?: string;
  status?: Status;
  /** Its program reported being active and has gone quiet since, with when that was */
  idle?: { updated?: string };
  /** How the terminal's own command ended, once it has; a command typed into a shell leaves none */
  exit?: number;
  /** The pane the tab last had focused, or its first terminal */
  focused?: string;
  /** The working directory of every terminal in the tab */
  cwds: string[];
  panes: number;
};
/** host is "" for this Mac, or the label of a host in `rex hosts` */
export type Session = { id: string; label: string; host: string; tabs: Tab[] };
export type Project = { path: string; name: string; host: string; modified?: number };

// Most pressing first. Rex's other state, idle, is shown as no status.
export const STATES: Record<State, string> = {
  blocked: "Needs you",
  error: "Error",
  working: "Working",
  done: "Done",
};
const RANK = Object.keys(STATES);

const KINDS: Record<string, string> = {
  permission: "Needs permission",
  question: "Has a question",
  auth: "Needs a password",
};

export function statusTitle(status: Status) {
  if (status.state === "blocked" && status.kind && KINDS[status.kind]) return KINDS[status.kind];
  return STATES[status.state] + (status.progress === undefined ? "" : ` ${status.progress}%`);
}

type Foreground = { argv0?: string; name?: string; path?: string; cwd?: string };
type Terminal = {
  process?: { foreground?: Foreground | null; home?: string; last_exit?: { exit_code?: number } | null };
  title?: { title?: string };
  program_status?: { records?: unknown };
};
type StatusRecord = {
  state: string;
  kind?: string;
  progress?: number;
  app?: string;
  effective_app?: string;
  msg?: string;
  updated_at?: string;
};
type Window = { window_id: string; label?: string; focused_block_id?: string; layers?: unknown };
type SessionSnapshot = {
  view: { session_id: string; label?: string; windows?: unknown };
  blocks?: Record<string, Terminal>;
};

// Lua has one kind of table, so an empty list arrives as {}
function list<T>(value: unknown) {
  return Array.isArray(value) ? (value as T[]) : [];
}

// A login shell is -zsh, and the name of a program started by a version manager can be its version
function programName(foreground: Foreground) {
  const name = foreground.argv0?.split("/").pop()?.replace(/^-/, "") || foreground.name;
  return name || undefined;
}

// Programs put spinners and status glyphs in front of their titles
function cleanTitle(title?: string) {
  return title?.replace(/^[^\p{L}\p{N}~/.([]+/u, "").trim() || undefined;
}

const validDate = (value?: string) => (Number.isNaN(Date.parse(value ?? "")) ? undefined : value);
const idleSince = (record?: StatusRecord) => record && { updated: validDate(record.updated_at) };

function tab(window: Window, blocks: Record<string, Terminal>): Tab {
  const ids = list<{ blocks?: unknown }>(window.layers).flatMap((layer) =>
    list<{ block_id: string }>(layer.blocks).map((b) => b.block_id),
  );
  const terminals = ids.flatMap((id) => (blocks[id] ? { id, ...blocks[id] } : []));
  const focusedId = blocks[window.focused_block_id ?? ""] ? window.focused_block_id : terminals[0]?.id;
  const focused = blocks[focusedId ?? ""];
  const foreground = focused?.process?.foreground ?? {};
  const program = programName(foreground);

  const records = terminals.flatMap((t) =>
    list<StatusRecord>(t.program_status?.records).map((r) => ({ ...r, block: t.id })),
  );
  const record = records
    .filter((r) => RANK.includes(r.state))
    .sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state))[0];

  // Rex names unlabelled tabs "Window 1a2b3c4d"; those go by the terminal's title instead
  const label = /^Window [0-9a-f]+$/.test(window.label ?? "") ? undefined : window.label;

  return {
    id: window.window_id,
    name: label || cleanTitle(focused?.title?.title) || program || "Tab",
    program,
    path: foreground.path,
    cwd: foreground.cwd,
    home: focused?.process?.home,
    status: record && {
      state: record.state as State,
      kind: record.kind,
      progress: record.progress,
      app: record.effective_app ?? record.app,
      msg: record.msg,
      updated: validDate(record.updated_at),
      block: record.block,
    },
    idle: record ? undefined : idleSince(records.find((r) => r.state === "idle")),
    exit: focused?.process?.last_exit?.exit_code,
    focused: focusedId,
    cwds: terminals.flatMap((t) => t.process?.foreground?.cwd ?? []),
    panes: ids.length,
  };
}

/**
 * The sessions, host labels and count of failed terminal reads in one line printed by assets/watch.lua,
 * or nothing for any other line
 */
export function parseSnapshot(
  host: string,
  line: string,
): { sessions: Session[]; hosts: string[]; unread: number } | undefined {
  let snapshot: { sessions?: unknown; hosts?: unknown; unread?: unknown };
  try {
    snapshot = JSON.parse(line);
  } catch {
    return;
  }
  if (!snapshot?.sessions) return;
  const sessions = list<SessionSnapshot>(snapshot.sessions)
    .filter((s) => s.view?.session_id)
    .map(({ view, blocks }) => ({
      id: view.session_id,
      label: view.label ?? "",
      host,
      tabs: list<Window>(view.windows).map((window) => tab(window, blocks ?? {})),
    }));
  const unread = typeof snapshot.unread === "number" ? snapshot.unread : 0;
  return { sessions, hosts: list<string>(snapshot.hosts), unread };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const inside = (path: string, dir: string) => path === dir || path.startsWith(dir + "/");

/**
 * A project's session is the one named exactly after it, or else the only one named after it loosely
 * (ignoring case and punctuation), or else one named after no project whose terminals are all in it.
 * A loose name is ambiguous, and so ignored, when another of the host's projects or sessions shares it.
 */
export function projectSession(project: Project, projects: Project[], sessions: Session[]) {
  const others = projects.filter((p) => p.host === project.host);
  const names = new Set(others.map((p) => slug(p.name)));
  const exact = sessions.find((s) => s.label === project.name);
  if (exact) return exact;

  const key = slug(project.name);
  const loose = sessions.filter((s) => slug(s.label) === key && !others.some((p) => p.name === s.label));
  const sharedKey = others.filter((p) => slug(p.name) === key).length > 1;
  if (loose.length === 1 && !sharedKey) return loose[0];

  return sessions.find((s) => {
    const cwds = s.tabs.flatMap((t) => t.cwds);
    return !names.has(slug(s.label)) && cwds.length > 0 && cwds.every((cwd) => inside(cwd, project.path));
  });
}

/** Home folders shown as ~, on other machines too */
export function tilde(path: string, home?: string) {
  if (home && inside(path, home)) return "~" + path.slice(home.length);
  return path.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~");
}
