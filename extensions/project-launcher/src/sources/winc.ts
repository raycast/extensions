import { Color } from "@raycast/api";
import { readFile, rename, unlink, writeFile } from "fs/promises";
import { homedir } from "os";
import path from "path";
import { createProject, projectId, remoteProjectId, type Project, type RemoteTarget } from "../core/project";
import type { RemoveOutcome, SourceDefinition } from "./types";

/** Guards against pathological histories; plenty for a launcher. */
const MAX_ENTRIES = 200;

/** Read/modify/write cycles allowed before a busy Winc is reported instead. */
const WRITE_ATTEMPTS = 3;

/**
 * A remote workspace is stored as a pseudo path:
 * `/dev/null/winc-remote:<host><path on the remote machine>`. The host is the
 * SSH config alias Winc connected to, so `/root` belongs to that machine and
 * must not be resolved against the local disk.
 */
const REMOTE_ENTRY = /(?:^|\/)dev\/null\/winc-remote:([^/]+)(\/.*)?$/;

interface WincEntry {
  /** Local absolute path, or the path on the remote machine. */
  path: string;
  /** Set when the entry points at an SSH workspace. */
  remote?: RemoteTarget;
}

/**
 * Winc is not a VS Code fork: it keeps its state in a single `state.json`, whose
 * `recent` array holds the opened folders, most recent first.
 */
export const wincSource: SourceDefinition<"winc"> = {
  id: "winc",
  label: "Winc",
  icon: "winc.png",
  color: Color.Magenta,
  preferenceKey: "sourceWinc",
  app: { name: "Winc", bundleId: "com.deeix.winc", urlScheme: "winc", aliases: ["Winc", "Winc.exe"] },
  async load() {
    const recent = await readRecentProjects();

    return {
      projects: recent.map((entry, rank) => {
        const parsed = parseEntry(entry);

        return createProject({
          path: parsed.path,
          source: "winc",
          rank,
          remote: parsed.remote,
        });
      }),
    };
  },
  remove(project: Project): Promise<RemoveOutcome> {
    return removeRecentProject(project.id);
  },
};

/** Data directory of Winc, mirroring the layout of the app itself. */
function stateDirectory(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, "winc");
  }

  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", "winc");
  }

  return path.join(homedir(), ".config", "winc");
}

/**
 * Reads `recent` from `state.json`. Loading never writes the file — Winc
 * rewrites it itself, and a missing or half-written file simply yields no
 * projects.
 */
async function readRecentProjects(): Promise<string[]> {
  let raw: string;
  try {
    raw = await readFile(path.join(stateDirectory(), "state.json"), "utf8");
  } catch {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const recent = isRecord(parsed) ? parsed.recent : undefined;
  if (!Array.isArray(recent)) {
    return [];
  }

  const seen = new Set<string>();
  const projects: string[] = [];

  for (const entry of recent) {
    if (projects.length >= MAX_ENTRIES) {
      break;
    }

    if (typeof entry !== "string" || !entry || seen.has(entry)) {
      continue;
    }

    seen.add(entry);
    projects.push(entry);
  }

  return projects;
}

/**
 * Removes a project from `recent`.
 *
 * The whole file is read and written back, because `state.json` holds the rest
 * of the editor's state too: only the `recent` array is replaced. The write
 * goes through a temporary file, so a failure cannot leave Winc with a half
 * written state.
 *
 * Winc saves that same file by itself. Swapping in a copy that was read before
 * one of those saves would drop whatever it wrote in between — unrelated to the
 * removed project — so the swap is refused unless the file still holds exactly
 * the bytes this cycle started from, and the whole read/modify cycle is repeated
 * when Winc got there first.
 */
async function removeRecentProject(targetId: string): Promise<RemoveOutcome> {
  const statePath = path.join(stateDirectory(), "state.json");
  const temporaryPath = `${statePath}.tmp`;

  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    let raw: string;
    try {
      raw = await readFile(statePath, "utf8");
    } catch {
      return "not-found";
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return "not-found";
    }

    if (!isRecord(parsed)) {
      return "not-found";
    }

    const recent: unknown[] = Array.isArray(parsed.recent) ? parsed.recent : [];
    const remaining = recent.filter((entry) => typeof entry !== "string" || entryId(entry) !== targetId);
    if (remaining.length === recent.length) {
      return "not-found";
    }

    await writeFile(temporaryPath, JSON.stringify({ ...parsed, recent: remaining }, null, 2), "utf8");

    if (await swapIfUnchanged(statePath, temporaryPath, raw)) {
      return "removed";
    }
  }

  throw new Error("Winc kept saving state.json while it was being rewritten, so nothing was removed. Try again.");
}

/**
 * Replaces `file` with `temporaryPath` only while it still holds `content`.
 *
 * Winc writes `state.json` on its own schedule, so a copy taken earlier must
 * never win over one of its saves: the verification is the last thing to happen
 * before the swap, and the swap is abandoned — temp file discarded, nothing
 * written — as soon as the content moved. macOS and Windows have no
 * compare-and-swap for files, so a save landing inside the microseconds between
 * the verification and the rename is unavoidable; a save landing after the swap
 * is expected and simply wins, as the README notes under known limitations.
 *
 * Returns whether the file was replaced.
 */
async function swapIfUnchanged(file: string, temporaryPath: string, content: string): Promise<boolean> {
  if (!(await holdsExactly(file, content))) {
    await discard(temporaryPath);
    return false;
  }

  try {
    await rename(temporaryPath, file);
    return true;
  } catch (error) {
    await discard(temporaryPath);
    throw error;
  }
}

/** Whether the file still holds `content`, i.e. Winc has not saved in the meantime. */
async function holdsExactly(file: string, content: string): Promise<boolean> {
  try {
    return (await readFile(file, "utf8")) === content;
  } catch {
    return false;
  }
}

async function discard(file: string): Promise<void> {
  try {
    await unlink(file);
  } catch {
    // Nothing left to clean up.
  }
}

/** Identity of a stored entry, matching `Project.id` so removal can find it. */
function entryId(entry: string): string {
  const parsed = parseEntry(entry);
  return parsed.remote ? remoteProjectId(parsed.remote.uri) : projectId(path.resolve(parsed.path));
}

/**
 * Reads one `recent` entry. Local folders are used as they are; a remote
 * workspace is split into its SSH host and the path on that machine, and gets
 * the same `vscode-remote://` URI the forks store, so both kinds of editors
 * describe the same workspace with the same identity.
 */
function parseEntry(entry: string): WincEntry {
  // Winc writes a pseudo path; a Windows remote may carry backslashes.
  const match = entry.replace(/\\/g, "/").match(REMOTE_ENTRY);
  if (!match) {
    return { path: entry };
  }

  const host = match[1];
  const remotePath = match[2] ?? "/";

  return { path: remotePath, remote: remoteTarget(host, remotePath) };
}

function remoteTarget(host: string, remotePath: string): RemoteTarget {
  const authority = `ssh-remote+${host}`;

  return {
    authority,
    uri: `vscode-remote://${encodeURIComponent(authority)}${encodePath(remotePath)}`,
    path: remotePath,
  };
}

/** Percent-encodes every segment, keeping the separators intact. */
function encodePath(remotePath: string): string {
  return remotePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
