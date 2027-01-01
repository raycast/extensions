import { environment, getApplications, open, showHUD, showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import { join } from "path";
import { promisify } from "util";
import { Host, HostsResponse, RemoteProtocol, Session, SessionsResponse } from "./types";

const execFileAsync = promisify(execFile);

export const SUBSPACE_BUNDLE_ID = "com.tarikkavaz.subspace";
// The subspace:// URL scheme and the AppleScript commands first ship in this version.
export const MIN_SUBSPACE_VERSION = "0.1.2";
// The JSON schema this extension understands.
const SUPPORTED_SCHEMA = 1;

export const DEFAULT_PORTS: Record<RemoteProtocol, number> = { vnc: 5900, rdp: 3389 };

type InstalledSubspace = { path: string; version: string };

export class SubspaceError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "SubspaceError";
  }
}

// Menu bar commands run in the background, where the Toast API throws. Use a HUD there.
export async function notifyFailure(title: string, error?: unknown): Promise<void> {
  if (environment.entryPointMode === "menu-bar") {
    const message = error === undefined ? undefined : error instanceof Error ? error.message : String(error);
    await showHUD(message ? `${title}: ${message}` : title);
  } else if (error !== undefined) {
    await showFailureToast(error, { title });
  } else {
    await showToast({ style: Toast.Style.Failure, title });
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((part) => parseInt(part, 10) || 0);
  const pb = b.split(".").map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function findSubspace(): Promise<InstalledSubspace | undefined> {
  const copies = (await getApplications()).filter((app) => app.bundleId === SUBSPACE_BUNDLE_ID);
  if (copies.length === 0) return undefined;
  // Prefer the installed app over build products that Spotlight also finds.
  const app =
    copies.find((c) => c.path.replace(/\/$/, "") === "/Applications/Subspace.app") ??
    // Only a top-level Applications folder: Xcode archives also contain ".../Products/Applications/Subspace.app".
    copies.find((c) => /^(\/Users\/[^/]+)?\/Applications\/[^/]+\.app\/?$/.test(c.path)) ??
    copies[0];
  const { stdout } = await execFileAsync("/usr/bin/plutil", [
    "-extract",
    "CFBundleShortVersionString",
    "raw",
    "-o",
    "-",
    join(app.path, "Contents", "Info.plist"),
  ]);
  return { path: app.path, version: stdout.trim() };
}

/** Finds Subspace and checks its version. Throws a SubspaceError that names the problem. */
export async function requireSubspace(): Promise<InstalledSubspace> {
  let subspace: InstalledSubspace | undefined;
  try {
    subspace = await findSubspace();
  } catch (error) {
    throw new SubspaceError(`Could not read Subspace's version: ${error instanceof Error ? error.message : error}`);
  }
  if (!subspace) {
    throw new SubspaceError(
      "Subspace is not installed",
      "Install it with: brew install --cask tarikkavaz/tap/subspace",
    );
  }
  if (compareVersions(subspace.version, MIN_SUBSPACE_VERSION) < 0) {
    throw new SubspaceError(
      `Subspace ${MIN_SUBSPACE_VERSION} or later is needed (installed: ${subspace.version})`,
      "Update Subspace from its menu: Check for Updates.",
    );
  }
  return subspace;
}

/** True when Subspace runs. Asks System Events nothing and sends Subspace no event, so it never launches it. */
export async function isSubspaceRunning(): Promise<boolean> {
  const result = await runAppleScript(`application id "${SUBSPACE_BUNDLE_ID}" is running`);
  return result.trim() === "true";
}

// osascript ends its error text with the Apple event error number, for example "... (-1743)".
function errorNumber(error: unknown): number | undefined {
  const text = error instanceof Error ? error.message : String(error);
  const match = text.match(/\((-?\d+)\)\s*$/m);
  return match ? Number(match[1]) : undefined;
}

/**
 * Runs fixed AppleScript statements inside a tell block to Subspace. Values never become script
 * text: they are passed as arguments and read as `item n of argv`.
 */
async function tellSubspace(statements: string, args: string[] = []): Promise<string> {
  await requireSubspace();
  const script = `on run argv\ntell application id "${SUBSPACE_BUNDLE_ID}"\n${statements}\nend tell\nend run`;
  try {
    return await runAppleScript(script, args);
  } catch (error) {
    switch (errorNumber(error)) {
      case -1743:
        throw new SubspaceError(
          "Raycast is not allowed to control Subspace",
          "Turn on Subspace under Raycast in System Settings > Privacy & Security > Automation.",
        );
      case -1728:
        throw new SubspaceError("That session is no longer open");
      case -50:
        throw new SubspaceError("Subspace did not accept the session id");
      case -1708:
        throw new SubspaceError(
          "This Subspace version does not understand the command",
          "Update Subspace from its menu: Check for Updates.",
        );
      default:
        throw error;
    }
  }
}

function parseResponse<T extends { schema: number }>(text: string): T {
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    throw new SubspaceError("Subspace returned data this extension cannot read");
  }
  if (parsed.schema !== SUPPORTED_SCHEMA) {
    throw new SubspaceError(
      `Subspace uses data format ${parsed.schema}; this extension reads format ${SUPPORTED_SCHEMA}`,
      parsed.schema > SUPPORTED_SCHEMA ? "Update the Subspace extension in Raycast." : "Update Subspace.",
    );
  }
  return parsed;
}

export async function listHosts(): Promise<Host[]> {
  return parseResponse<HostsResponse>(await tellSubspace("return (list hosts)")).hosts;
}

/** The open sessions, or none when Subspace is not running (it is never launched for this). */
export async function listSessions(): Promise<Session[]> {
  if (!(await isSubspaceRunning())) return [];
  return parseResponse<SessionsResponse>(await tellSubspace("return (list sessions)")).sessions;
}

export async function disconnectSession(sessionId: string): Promise<void> {
  await tellSubspace("disconnect (item 1 of argv)", [sessionId]);
}

export async function focusSession(sessionId: string): Promise<void> {
  // A background app cannot bring itself to the front (cooperative activation since macOS 14),
  // so the script activates it after focusing the session.
  await tellSubspace("focus session (item 1 of argv)\nactivate", [sessionId]);
}

// Percent-encode by hand: URLSearchParams turns spaces into "+".
function buildURL(action: string, params: Record<string, string | number | undefined>): string {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && String(value).trim() !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value).trim())}`)
    .join("&");
  return query ? `subspace://${action}?${query}` : `subspace://${action}`;
}

/** Opens a subspace:// link in the copy that passed the version check. Throws a SubspaceError on failure. */
async function openSubspaceURL(action: string, params: Record<string, string | number | undefined>): Promise<void> {
  const subspace = await requireSubspace();
  try {
    await open(buildURL(action, params), subspace.path);
  } catch (error) {
    throw new SubspaceError(`Could not open Subspace: ${error instanceof Error ? error.message : error}`);
  }
}

export function connectHost(id: string, viewOnly = false): Promise<void> {
  return openSubspaceURL("connect", { id, viewOnly: viewOnly ? 1 : undefined });
}

export function connectAddress(address: string, port: number | undefined, protocol: RemoteProtocol): Promise<void> {
  return openSubspaceURL("connect", { address, port, protocol });
}

export function wakeHost(id: string): Promise<void> {
  return openSubspaceURL("wake", { id });
}

export function editHost(id: string): Promise<void> {
  return openSubspaceURL("edit", { id });
}

export type NewHostFields = { address: string; port?: number; protocol: RemoteProtocol; name?: string; group?: string };

export function addHost(fields: NewHostFields): Promise<void> {
  return openSubspaceURL("add", fields);
}

export async function openSubspaceApp(): Promise<void> {
  const subspace = await findSubspace();
  if (!subspace) throw new SubspaceError("Subspace is not installed");
  await open(subspace.path);
}

/** Shows a SubspaceError's hint as the toast or HUD message, and any other error as is. */
export async function reportError(title: string, error: unknown): Promise<void> {
  if (error instanceof SubspaceError) {
    await notifyFailure(error.message, error.hint);
  } else {
    await notifyFailure(title, error);
  }
}
