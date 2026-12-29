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

// "session:N" focuses window N on any multiplexer, numbered like Window.Index, so windows
// that share a name are told apart
export async function switchToWindow(session: string, window: Window): Promise<void> {
  await connectToSession(`${session}:${window.Index}`);
}

export type WorktreeSource = "browser" | "clipboard";

export async function connectToWorktree(source: WorktreeSource): Promise<void> {
  await runOrReject("sesh", ["worktree", "connect", `--${source}`, "--switch"]);
}
