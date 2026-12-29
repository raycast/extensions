import { run } from "./env";

export interface Session {
  Src: string; // "tmux" for any running session (tmux, Rex or herdr), or config, zoxide, tmuxinator
  Name: string; // The display name
  Path: string; // The absolute directory path
  Score: number; // The score of the session (from Zoxide)
  Attached: number; // Whether the session is currently attached
  Windows: number; // The number of windows in the session
  Icon?: string;
  Alias?: string;
  AliasAutoConnect?: boolean;
  TmuxWindows?: Window[];
  Worktree?: Worktree;
}

export interface Worktree {
  Repo: string;
  Name: string;
  Number: number;
  RefType: string;
  Title: string;
  State: string;
}

export interface Window {
  Name: string;
  Path: string;
  Index: number;
  Active: boolean;
}

export const UPGRADE_SESH_MESSAGE = "Please upgrade to the latest version of the sesh CLI";

export async function getSessions({ tmuxOnly = false, noCache = false } = {}): Promise<Session[]> {
  const args = [
    "list",
    "--json",
    "--hide-duplicates",
    ...(tmuxOnly ? ["--tmux"] : []),
    ...(noCache ? ["--no-cache"] : []),
  ];
  let stdout: string;
  try {
    stdout = await runOrReject("sesh", args);
  } catch {
    if (noCache) {
      return getSessions({ tmuxOnly });
    }
    throw UPGRADE_SESH_MESSAGE;
  }
  try {
    return JSON.parse(stdout) ?? [];
  } catch {
    throw UPGRADE_SESH_MESSAGE;
  }
}

export function getSeshVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    run("sesh", ["--version"], (error, stdout) => {
      if (error && error.code === "ENOENT") {
        return resolve(null);
      }
      return resolve(stdout.trim());
    });
  });
}

// Only the exit code means failure: sesh, tmux and rex also print warnings on stderr
function runOrReject(file: string, args: string[]): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    run(file, args, (error, stdout, stderr) => {
      if (error) {
        console.error("error ", error);
        console.error("stderr ", stderr);
        return reject(stderr.trim() || error.message);
      }
      if (stderr) {
        console.warn("stderr ", stderr);
      }
      return resolve(stdout);
    });
  });
}

export async function connectToSession(session: string): Promise<void> {
  await runOrReject("sesh", ["connect", "--switch", session]);
}

export async function getWindows(session: string): Promise<Window[]> {
  const stdout = await runOrReject("sesh", ["window", "list", "--json", "--target", session]);
  return JSON.parse(stdout) ?? [];
}

export interface SessionWindows {
  name: string;
  windows: Window[];
  error?: string;
}

export async function getSessionWindows(sessions: Session[]): Promise<SessionWindows[]> {
  const tmuxSessions = sessions.filter((session) => session.Src === "tmux");
  // sesh < 2.32 doesn't include TmuxWindows in `list --json`, so fetch them per session
  const results = await Promise.allSettled(
    tmuxSessions.map((session) => session.TmuxWindows ?? getWindows(session.Name)),
  );
  return tmuxSessions.map((session, i) => {
    const result = results[i];
    return result.status === "fulfilled"
      ? { name: session.Name, windows: result.value }
      : { name: session.Name, windows: [], error: String(result.reason) };
  });
}

export async function connectToWindow(session: string, name: string, { create = false } = {}): Promise<void> {
  await runOrReject("sesh", [
    "window",
    "connect",
    "--switch",
    "--target",
    session,
    ...(create ? ["--new"] : []),
    "--",
    name,
  ]);
}

async function rexFocus(session: string, index: number): Promise<void> {
  // rex focus N selects the Nth window, numbered from 1 like sesh's Index
  const focus = (name: string) => ["focus", "--session", name, String(index)];
  try {
    // local session names can contain @, so try the whole name before <session>@<host>
    await runOrReject("rex", focus(session));
  } catch (localError) {
    const at = session.lastIndexOf("@");
    if (at <= 0) {
      throw localError;
    }
    await runOrReject("rex", ["--server", session.slice(at + 1), ...focus(session.slice(0, at))]);
  }
}

export async function selectWindow(session: string, index: number): Promise<void> {
  try {
    // the = prefix makes tmux match the session name exactly
    await runOrReject("tmux", ["select-window", "-t", `=${session}:${index}`]);
  } catch (tmuxError) {
    // sesh doesn't say which multiplexer a session is in
    await rexFocus(session, index).catch(() => {
      throw tmuxError;
    });
  }
}

export async function switchToWindow(session: string, window: Window, sessionWindows: Window[]) {
  // sesh picks the lowest-indexed window when names repeat, target duplicates by index
  if (sessionWindows.filter((w) => w.Name === window.Name).length > 1) {
    await selectWindow(session, window.Index);
    await connectToSession(session);
  } else {
    await connectToWindow(session, window.Name);
  }
}

export type WorktreeSource = "browser" | "clipboard";

export async function connectToWorktree(source: WorktreeSource): Promise<void> {
  await runOrReject("sesh", ["worktree", "connect", `--${source}`, "--switch"]);
}
