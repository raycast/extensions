import { spawn } from "child_process";
import { randomUUID } from "crypto";
import { closeSync, mkdirSync, openSync, readFileSync } from "fs";
import { join } from "path";
import { environment, updateCommandMetadata } from "@raycast/api";
import { writeFileAtomically } from "../files/write-file-atomically";
import type { SubtitleRevision } from "../commands/launch-context";

// The operation lock serializes device access. Revisions protect subtitles from delayed launches.
export type SubtitleChannel = "listening-mode" | "conversation-awareness" | "status";

export interface CommandSubtitleOptions {
  channel: SubtitleChannel;
  revision?: SubtitleRevision;
}

interface RevisionState {
  listeningMode: SubtitleRevision | null;
  conversationAwareness: SubtitleRevision | null;
  status: SubtitleRevision | null;
}

const INITIAL_REVISION_STATE: RevisionState = {
  listeningMode: null,
  conversationAwareness: null,
  status: null,
};

const LOCKF_PATH = "/usr/bin/lockf";
const LOCK_TIMEOUT_SECONDS = "10";
export const DEFAULT_COMMAND_SUBTITLE = "Pods Control";

const METADATA_LOCK_NAME = "subtitle-metadata.lock";

const OPERATION_LOCK_NAME = "subtitle-operation.lock";
const REVISION_STATE_NAME = "subtitle-metadata.json";

function pathFor(name: string): string {
  const path = environment.supportPath;
  mkdirSync(path, { recursive: true });
  return join(path, name);
}

function waitForLockf(
  child: ReturnType<typeof spawn>,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => {
      resolve({ code, signal });
    });
  });
}

async function withOperatingSystemLock<T>(path: string, operation: () => Promise<T>): Promise<T> {
  // Keep the descriptor open: it holds the lock after lockf exits.
  const descriptor = openSync(path, "a+");
  try {
    // The 4th stdio entry is fd 3 in the child, which is the "3" lockf receives.
    const lockf = spawn(LOCKF_PATH, ["-s", "-t", LOCK_TIMEOUT_SECONDS, "3"], {
      stdio: ["ignore", "ignore", "ignore", descriptor],
    });
    const result = await waitForLockf(lockf);
    if (result.code !== 0) {
      throw new Error(
        `Could not acquire subtitle coordination lock (exit ${result.code ?? "unknown"}, ${result.signal ?? "no signal"})`,
      );
    }
    return await operation();
  } finally {
    closeSync(descriptor);
  }
}

async function withFileLock<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const path = pathFor(name);
  return withOperatingSystemLock(path, operation);
}

function revisionForChannel(state: RevisionState, channel: SubtitleChannel): SubtitleRevision | null {
  if (channel === "listening-mode") return state.listeningMode;
  if (channel === "conversation-awareness") return state.conversationAwareness;
  return state.status;
}

function setRevisionForChannel(
  state: RevisionState,
  channel: SubtitleChannel,
  revision: SubtitleRevision,
): RevisionState {
  // A feature change also makes any pending status subtitle stale, so it takes the status revision too.
  if (channel === "listening-mode") return { ...state, listeningMode: revision, status: revision };
  if (channel === "conversation-awareness") return { ...state, conversationAwareness: revision, status: revision };
  return { ...state, status: revision };
}

function readRevisionState(): RevisionState {
  try {
    const parsed = JSON.parse(readFileSync(pathFor(REVISION_STATE_NAME), "utf8")) as Partial<RevisionState> | null;
    if (parsed === null || typeof parsed !== "object") {
      return { ...INITIAL_REVISION_STATE };
    }
    return {
      listeningMode:
        typeof parsed.listeningMode === "string" && parsed.listeningMode.length > 0
          ? parsed.listeningMode
          : INITIAL_REVISION_STATE.listeningMode,
      conversationAwareness:
        typeof parsed.conversationAwareness === "string" && parsed.conversationAwareness.length > 0
          ? parsed.conversationAwareness
          : INITIAL_REVISION_STATE.conversationAwareness,
      status:
        typeof parsed.status === "string" && parsed.status.length > 0 ? parsed.status : INITIAL_REVISION_STATE.status,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" || error instanceof SyntaxError) {
      return { ...INITIAL_REVISION_STATE };
    }
    throw error;
  }
}

function writeRevisionState(state: RevisionState): void {
  writeFileAtomically(pathFor(REVISION_STATE_NAME), JSON.stringify(state));
}

async function reserveSubtitleRevisionUnderMetadataLock(channel: SubtitleChannel): Promise<SubtitleRevision> {
  return withFileLock(METADATA_LOCK_NAME, async () => {
    const state = readRevisionState();
    const revision = randomUUID();
    writeRevisionState(setRevisionForChannel(state, channel, revision));
    return revision;
  });
}

async function reserveSnapshotRevisionUnderMetadataLock(): Promise<SubtitleRevision> {
  return withFileLock(METADATA_LOCK_NAME, async () => {
    const revision = randomUUID();
    writeRevisionState({
      listeningMode: revision,
      conversationAwareness: revision,
      status: revision,
    });
    return revision;
  });
}

export async function reserveSubtitleRevisionForReset(channel: SubtitleChannel): Promise<SubtitleRevision> {
  return withFileLock(OPERATION_LOCK_NAME, () => reserveSubtitleRevisionUnderMetadataLock(channel));
}

export async function withSubtitleOperation<T>(
  channel: SubtitleChannel,
  operation: (revision: SubtitleRevision) => Promise<T>,
): Promise<T> {
  return withFileLock(OPERATION_LOCK_NAME, async () => {
    const revision = await reserveSubtitleRevisionUnderMetadataLock(channel);
    return operation(revision);
  });
}

export async function withSubtitleSnapshotOperation<T>(
  operation: (revision: SubtitleRevision) => Promise<T>,
): Promise<T> {
  return withFileLock(OPERATION_LOCK_NAME, async () => {
    const revision = await reserveSnapshotRevisionUnderMetadataLock();
    return operation(revision);
  });
}

async function writeSubtitleForRevision(
  subtitle: string | null,
  channel: SubtitleChannel,
  revision: SubtitleRevision,
): Promise<void> {
  await withFileLock(METADATA_LOCK_NAME, async () => {
    if (revisionForChannel(readRevisionState(), channel) !== revision) return;
    await updateCommandMetadata({ subtitle: subtitle ?? DEFAULT_COMMAND_SUBTITLE });
  });
}

async function clearSubtitleAfterPublicationFailure(
  channel: SubtitleChannel,
  revision: SubtitleRevision,
): Promise<void> {
  try {
    await writeSubtitleForRevision(null, channel, revision);
  } catch (error) {
    console.error("Failed to restore the command subtitle", error);
  }
}

export async function resetCommandSubtitle(options: CommandSubtitleOptions): Promise<void> {
  const revision = options.revision;
  try {
    if (revision) {
      await writeSubtitleForRevision(null, options.channel, revision);
      return;
    }
    await withSubtitleOperation(options.channel, async (operationRevision) => {
      await writeSubtitleForRevision(null, options.channel, operationRevision);
    });
  } catch (error) {
    console.error("Failed to restore the command subtitle", error);
  }
}

export async function publishCommandSubtitle(subtitle: string, options: CommandSubtitleOptions): Promise<void> {
  let revision = options.revision;
  try {
    if (revision) {
      await writeSubtitleForRevision(subtitle, options.channel, revision);
    } else {
      await withSubtitleOperation(options.channel, async (operationRevision) => {
        revision = operationRevision;
        await writeSubtitleForRevision(subtitle, options.channel, operationRevision);
      });
    }
  } catch (error) {
    console.error("Failed to update the command subtitle", error);
    if (revision) {
      await clearSubtitleAfterPublicationFailure(options.channel, revision);
    }
  }
}
