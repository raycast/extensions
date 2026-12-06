import { log } from "./log";
import { REX_CANDIDATES, resolveBinary } from "./paths";
import {
  activateRexApp,
  findProjectSession,
  RexClient,
  showSessionByName,
  type RexProject,
  type RexSession,
} from "./rex";

export interface RexOpenOptions {
  rexPath?: string;
  autoStart: boolean;
}

export type RexOpenOutcome =
  | { kind: "focused"; sessionId: string }
  | { kind: "started"; sessionId?: string }
  | { kind: "not-running" };

export function rexClient(rexPath?: string): RexClient {
  return new RexClient(resolveBinary("rex", rexPath, REX_CANDIDATES));
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Bring Rex forward on the session. AppleScript `show` first: it needs no Rex setting,
 * only the one-time macOS prompt. If that is refused, fall back to the CLI's
 * `session.select`, which needs Remote Control turned on in Rex.
 */
async function showSession(rex: RexClient, session: RexSession): Promise<void> {
  let scriptError: unknown;
  // A session made a moment ago can take a beat to reach the app's list.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await showSessionByName(session.label);
      return;
    } catch (error) {
      scriptError = error;
      // -1743/-1744: Automation permission refused or not answered; retrying won't help.
      if (/-174[34]/.test(message(error))) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  log("rex show via AppleScript failed", scriptError);

  try {
    await activateRexApp();
    let client = await rex.appClient();
    for (let i = 0; !client && i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      client = await rex.appClient();
    }
    if (!client) throw new Error("the Rex app did not connect to its server");
    await rex.selectSession(client, session.id);
  } catch (cliError) {
    log("rex show via session.select failed", cliError);
    throw new Error(
      "Rex could not be told to show the session. Allow Raycast to control Rex in " +
        "System Settings > Privacy & Security > Automation, or turn on Remote Control in " +
        "Rex Settings > General.",
    );
  }
}

/** Show the project's session if it has one; otherwise run its action (if allowed) and show the result. */
export async function openRexProject(
  project: RexProject,
  options: RexOpenOptions,
  force: "auto" | "start-another" = "auto",
): Promise<RexOpenOutcome> {
  const rex = rexClient(options.rexPath);

  if (force === "auto") {
    const session = findProjectSession(project, await rex.sessions());
    log("rex match", session ?? null);
    if (session) {
      await showSession(rex, session);
      return { kind: "focused", sessionId: session.id };
    }
    if (!options.autoStart) return { kind: "not-running" };
  }

  const sessionId = await rex.start(project);
  log("rex started", { project: project.name, sessionId });
  if (sessionId) await showSession(rex, { id: sessionId, label: project.name });
  else await activateRexApp();
  return { kind: "started", sessionId };
}
