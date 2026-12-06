import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const REX_BUNDLE_ID = "com.superlogical.rex";

/** A project is a `rex.action` in init.lua's "Projects" category; it creates a session labelled with the action name. */
export interface RexProject {
  /** Action name, which is also the label of the session it creates (`dex_playground`). */
  name: string;
  /** Name shown in lists: the action title without its "Open " prefix (`dex-playground`). */
  displayName: string;
  title: string;
  source?: string;
}

export interface RexSession {
  id: string;
  label: string;
}

interface RawAction {
  name?: string;
  kind?: string;
  title?: string;
  category?: string;
  source?: string;
}

export const PROJECT_CATEGORY = "Projects";

/** Pick the project actions out of `rex actions --json`. */
export function parseProjects(json: string): RexProject[] {
  const raw = JSON.parse(json) as { actions?: RawAction[] };
  const projects: RexProject[] = [];
  for (const action of raw.actions ?? []) {
    if (!action.name || action.category !== PROJECT_CATEGORY) continue;
    const title = action.title?.trim() || action.name;
    projects.push({
      name: action.name,
      displayName: title.replace(/^open\s+/i, "") || action.name,
      title,
      source: action.source,
    });
  }
  return projects;
}

/** Parse `rex ls --json`. */
export function parseSessions(json: string): RexSession[] {
  const raw = JSON.parse(json) as { sessions?: { session_id?: string; label?: string }[] };
  return (raw.sessions ?? [])
    .filter((s): s is { session_id: string; label?: string } => !!s.session_id)
    .map((s) => ({ id: s.session_id, label: s.label ?? "" }));
}

/** The session a project is running in, if any. Sessions are labelled with the action name. */
export function findProjectSession(
  project: RexProject,
  sessions: RexSession[],
): RexSession | undefined {
  return sessions.find((s) => s.label === project.name);
}

/**
 * Resolve a user-typed name against both the action name and the display name:
 * exact match first, then a unique prefix, then a unique substring. Case-insensitive,
 * and `-`/`_` are interchangeable so `dex-play` finds `dex_playground`.
 */
export function findRexProject(projects: RexProject[], query: string): RexProject | undefined {
  const norm = (s: string) => s.trim().toLowerCase().replace(/_/g, "-");
  const q = norm(query);
  if (!q) return undefined;
  const names = (p: RexProject) => [norm(p.name), norm(p.displayName)];
  const exact = projects.find((p) => names(p).includes(q));
  if (exact) return exact;
  const prefix = projects.filter((p) => names(p).some((n) => n.startsWith(q)));
  if (prefix.length === 1) return prefix[0];
  if (prefix.length > 1) return undefined;
  const contains = projects.filter((p) => names(p).some((n) => n.includes(q)));
  return contains.length === 1 ? contains[0] : undefined;
}

export class RexClient {
  constructor(private readonly binary: string) {}

  /** The CLI starts the local Rex server itself when it is not running. */
  async run(args: string[], timeout = 15_000): Promise<string> {
    const { stdout } = await execFileAsync(this.binary, args, {
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout;
  }

  async projects(): Promise<RexProject[]> {
    return parseProjects(await this.run(["actions", "--json"]));
  }

  async sessions(): Promise<RexSession[]> {
    return parseSessions(await this.run(["ls", "--json"]));
  }

  /** Run the project's action; returns the id of the session it created. */
  async start(project: RexProject): Promise<string | undefined> {
    const out = await this.run(["do", project.name, "--json"], 60_000);
    try {
      return (JSON.parse(out) as { session_id?: string }).session_id;
    } catch {
      return undefined;
    }
  }

  /** The connected Rex app's client id, if the app is running. */
  async appClient(): Promise<string | undefined> {
    const raw = JSON.parse(await this.run(["client", "ls", "--json"])) as {
      clients?: { client_id?: string; info?: { kind?: string } }[];
    };
    return raw.clients?.find((c) => c.info?.kind === "app")?.client_id;
  }

  /** Needs Remote Control turned on in Rex Settings > General. */
  async selectSession(clientId: string, sessionId: string): Promise<void> {
    await this.run(["-C", clientId, "do", "session.select", `session_id=${sessionId}`]);
  }
}

const SHOW_SCRIPT = `on run argv
  tell application id "${REX_BUNDLE_ID}"
    show (first session whose name is (item 1 of argv))
    activate
  end tell
end run`;

/**
 * Show the session in Rex and bring Rex to the front, through Rex's AppleScript dictionary.
 * Launches Rex if needed. macOS asks once to let Raycast control Rex.
 *
 * `show` alone switches the session but does not reliably raise the app, and when the
 * Raycast window closes macOS hands focus back to whichever app was in front before.
 * So activate in the same script, then once more after that hand-back has landed.
 */
export async function showSessionByName(label: string): Promise<void> {
  await execFileAsync("/usr/bin/osascript", ["-e", SHOW_SCRIPT, label], { timeout: 20_000 });
  await activateRexApp();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await activateRexApp();
}

export async function activateRexApp(): Promise<void> {
  await execFileAsync("/usr/bin/open", ["-b", REX_BUNDLE_ID], { timeout: 15_000 });
}
