import { constants as fsConstants } from "node:fs";
import { copyFile, cp, mkdir, open, readdir, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import { errnoCode, FileKitError, toWriteError } from "../errors";
import { validateFileName } from "../validation/filename";
import { candidateName } from "./names";

export type ConflictPolicy = "keep-both" | "skip" | "replace" | "ask";
export type ConflictDecision = "keep-both" | "skip" | "replace";

export interface ConflictHandlers {
  policy: ConflictPolicy;
  /** Called for the "ask" policy with the path that already exists. */
  ask?: (existingPath: string) => Promise<ConflictDecision>;
  /** Called before replacing. Returning false turns the replace into a skip. */
  confirmReplace?: (existingPath: string) => Promise<boolean>;
  /** Moves an existing item out of the way. Must not delete permanently. */
  trash: (path: string) => Promise<void>;
  /** Upper bound on "name N" attempts. */
  maxAttempts?: number;
}

export type CreateResult =
  { status: "created"; path: string; renamed: boolean; replacedPath?: string } | { status: "skipped"; path: string };

/** Claims `path` atomically. Must throw an error with code EEXIST when the path is taken, and nothing else may. */
export type Reserve = (path: string) => Promise<void>;

async function resolveDecision(handlers: ConflictHandlers, existing: string): Promise<ConflictDecision> {
  if (handlers.policy !== "ask") {
    return handlers.policy;
  }
  return handlers.ask ? handlers.ask(existing) : "keep-both";
}

/**
 * Creates something at `dir/name` without ever overwriting. `reserve` must fail with EEXIST if the
 * path exists (an exclusive create). Conflicts follow `handlers.policy`.
 */
export async function createExclusive(
  dir: string,
  rawName: string,
  reserve: Reserve,
  handlers: ConflictHandlers,
  isFolder: boolean,
): Promise<CreateResult> {
  const check = validateFileName(rawName);
  if (!check.ok) {
    throw new FileKitError("invalid-name", check.reason);
  }
  const name = check.name;
  const first = join(dir, name);

  try {
    await reserve(first);
    return { status: "created", path: first, renamed: false };
  } catch (error) {
    if (errnoCode(error) !== "EEXIST") {
      throw toWriteError(error, dir);
    }
  }

  let decision = await resolveDecision(handlers, first);
  if (decision === "replace" && isFolder) {
    // Replacing a whole folder is too destructive for a "create" command.
    decision = "keep-both";
  }
  if (decision === "replace" && handlers.confirmReplace && !(await handlers.confirmReplace(first))) {
    decision = "skip";
  }

  if (decision === "skip") {
    return { status: "skipped", path: first };
  }

  if (decision === "replace") {
    await handlers.trash(first);
    try {
      await reserve(first);
      return { status: "created", path: first, renamed: false, replacedPath: first };
    } catch (error) {
      if (errnoCode(error) === "EEXIST") {
        throw new FileKitError("name-exhausted", `${name} reappeared while replacing it`, "Try again.");
      }
      throw toWriteError(error, dir);
    }
  }

  const max = handlers.maxAttempts ?? 1000;
  for (let n = 2; n <= max; n += 1) {
    const candidate = join(dir, candidateName(name, n, isFolder));
    try {
      await reserve(candidate);
      return { status: "created", path: candidate, renamed: true };
    } catch (error) {
      if (errnoCode(error) !== "EEXIST") {
        throw toWriteError(error, dir);
      }
    }
  }
  throw new FileKitError("name-exhausted", `Couldn't find a free name for ${name}`, "Pick a different name.");
}

export interface CreateFileOptions {
  dir: string;
  name: string;
  content?: string | Uint8Array;
  executable?: boolean;
}

export async function createFile(options: CreateFileOptions, handlers: ConflictHandlers): Promise<CreateResult> {
  const mode = options.executable ? 0o755 : 0o644;
  const reserve: Reserve = async (path) => {
    const handle = await open(path, "wx", mode);
    try {
      if (options.content !== undefined && options.content.length > 0) {
        await handle.writeFile(options.content);
      }
      if (options.executable) {
        // The process umask may have stripped the execute bits.
        await handle.chmod(mode);
      }
    } catch (error) {
      await handle.close().catch(() => undefined);
      await unlink(path).catch(() => undefined);
      throw error;
    }
    await handle.close();
  };
  return createExclusive(options.dir, options.name, reserve, handlers, false);
}

export async function createFolder(dir: string, name: string, handlers: ConflictHandlers): Promise<CreateResult> {
  return createExclusive(dir, name, (path) => mkdir(path).then(() => undefined), handlers, true);
}

/**
 * Copies an existing file or folder into `dir` under `name` without overwriting anything.
 * Files use COPYFILE_EXCL; folders reserve the destination with mkdir first.
 */
export async function copyIntoExclusive(
  source: string,
  isDirectory: boolean,
  dir: string,
  name: string,
  handlers: ConflictHandlers,
): Promise<CreateResult> {
  if (!isDirectory) {
    return createExclusive(dir, name, (path) => copyFile(source, path, fsConstants.COPYFILE_EXCL), handlers, false);
  }
  const reserve: Reserve = async (path) => {
    await mkdir(path);
    try {
      // The reserved folder already exists, so copy the source's entries into it one by one.
      for (const entry of await readdir(source)) {
        await cp(join(source, entry), join(path, entry), {
          recursive: true,
          force: false,
          errorOnExist: true,
          preserveTimestamps: true,
          verbatimSymlinks: true,
        });
      }
    } catch (error) {
      await rm(path, { recursive: true, force: true }).catch(() => undefined);
      // Don't let an inner EEXIST look like a name conflict on the reserved folder.
      throw errnoCode(error) === "EEXIST" ? new Error(`Copy failed: ${(error as Error).message}`) : error;
    }
  };
  return createExclusive(dir, name, reserve, handlers, true);
}
