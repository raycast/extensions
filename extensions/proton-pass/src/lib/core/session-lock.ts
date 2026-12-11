import { PassCliError } from "../types";
import { CommandDescriptor } from "./exec";
import {
  checkLockState,
  PROMPT,
  PROMPT_AGAIN,
  terminalCommandLine,
  typeCode,
  TypedRun,
  typedRunError,
  UNLOCK_ARGS,
  UnlockOptions,
  unlockSession,
} from "./unlock";

const REMOVE_LOCK_ARGS = ["session", "remove-lock"] as const;
const createLockArgs = (seconds: number) => ["session", "create-lock", "--idle-timeout", String(seconds)];

/** The lock's delay was changed, or its lock was removed and couldn't be created again: the session has none then. */
export type LockChange = { state: "changed" } | { state: "lock_removed"; reason: PassCliError };

interface LockStep {
  /** Why it failed, unless it didn't. */
  error?: PassCliError;
  /** Failed, but Proton may have done it anyway: pass-cli had the code, and Proton didn't refuse it. */
  mayBeDone: boolean;
}

/** `confirmed` is what pass-cli prints once done. */
function lockStep(run: TypedRun, code: string, confirmed: string): LockStep {
  if (run.output.includes(confirmed)) return { mayBeDone: false };
  // What Proton answered, such as "Could not perform operation. Reason: InvalidValue" to a wrong code.
  const isRefused = run.output.includes("Reason: ");
  return { error: typedRunError(run, code, "pass-cli gave no reason."), mayBeDone: run.isTyped && !isRefused };
}

async function typeRemoval(command: CommandDescriptor, code: string, options: UnlockOptions): Promise<LockStep> {
  const run = await typeCode(command, REMOVE_LOCK_ARGS, code, options);
  return lockStep(run, code, "Session lock removed successfully");
}

async function typeCreation(
  command: CommandDescriptor,
  code: string,
  seconds: number,
  options: UnlockOptions,
): Promise<LockStep> {
  const run = await typeCode(command, createLockArgs(seconds), code, options, [PROMPT, PROMPT_AGAIN]);
  return lockStep(run, code, "Session locked successfully");
}

/** Whether the session has a lock, or nothing when pass-cli can't tell, e.g. offline. */
async function hasLock(command: CommandDescriptor, options: UnlockOptions): Promise<boolean | undefined> {
  try {
    return (await checkLockState(command, options)) !== "none";
  } catch {
    return undefined;
  }
}

const isEnded = (error: PassCliError) => error.type === "not_authenticated";

/** Creates the session's lock, for a session without one: pass-cli refuses otherwise. */
export async function createLock(
  command: CommandDescriptor,
  code: string,
  seconds: number,
  options: UnlockOptions = {},
): Promise<void> {
  const { error, mayBeDone } = await typeCreation(command, code, seconds, options);
  if (!error || (mayBeDone && !isEnded(error) && (await hasLock(command, options)))) return;
  throw error;
}

/**
 * Removes the session's lock, which checks its code. A locked session is unlocked first; pass-cli asks nothing for one
 * that isn't. Rejects when the lock is still there, and for a session without one.
 */
export async function removeSessionLock(
  command: CommandDescriptor,
  code: string,
  options: UnlockOptions = {},
): Promise<void> {
  await unlockSession(command, code, options);
  const removal = await typeRemoval(command, code, options);
  if (!removal.error) return;
  // Without a lock already, nothing has checked the code.
  const isDone = removal.mayBeDone && !isEnded(removal.error) && (await hasLock(command, options)) === false;
  if (!isDone) throw removal.error;
}

/**
 * Removes the lock, then creates it again with `next`'s code and delay: pass-cli has no command that changes either.
 * Rejects when the lock is still as it was, or when pass-cli can't say whether it's there after the creation failed.
 */
async function replaceLock(
  command: CommandDescriptor,
  code: string,
  next: { code: string; seconds: number },
  options: UnlockOptions,
): Promise<LockChange> {
  // A typo in a code that nothing checked would become the new code: the removal must have checked it.
  await removeSessionLock(command, code, options);

  const creation = await typeCreation(command, next.code, next.seconds, options);
  if (!creation.error) return { state: "changed" };
  if (isEnded(creation.error)) throw creation.error;
  const lock = await hasLock(command, options);
  if (lock) {
    if (creation.mayBeDone) return { state: "changed" };
    throw creation.error;
  }
  // Only a lock pass-cli says is gone is: what was known of the lock stays until then, as Proton may have created it.
  if (lock === undefined) throw creation.error;
  return { state: "lock_removed", reason: creation.error };
}

/** Changes how long the session may stay unused before it locks, keeping its code: see replaceLock. */
export function changeLockDelay(
  command: CommandDescriptor,
  code: string,
  seconds: number,
  options: UnlockOptions = {},
): Promise<LockChange> {
  return replaceLock(command, code, { code, seconds }, options);
}

/** Changes the lock's code, keeping its delay, which pass-cli must be given again: see replaceLock. */
export function changeLockCode(
  command: CommandDescriptor,
  code: string,
  newCode: string,
  seconds: number,
  options: UnlockOptions = {},
): Promise<LockChange> {
  return replaceLock(command, code, { code: newCode, seconds }, options);
}

/**
 * The commands that change the lock's delay in a terminal, or create the lock: PowerShell's on Windows. On one line: the
 * lines pasted after the first would be typed at its prompt. Each runs only if the one before it worked: a wrong code
 * isn't asked for again by the next.
 */
export function lockDelayCommandLine(
  cliPath: string,
  seconds: number,
  hasLock: boolean,
  platform?: NodeJS.Platform,
): string {
  const line = (args: readonly string[]) => terminalCommandLine(cliPath, args, platform);
  const create = line(createLockArgs(seconds));
  if (!hasLock) return create;
  return `${line(UNLOCK_ARGS)}; if ($?) { ${line(REMOVE_LOCK_ARGS)}; if ($?) { ${create} } }`;
}

/** The commands that remove the lock in a terminal: see lockDelayCommandLine. */
export function removeLockCommandLine(cliPath: string, platform?: NodeJS.Platform): string {
  const line = (args: readonly string[]) => terminalCommandLine(cliPath, args, platform);
  return `${line(UNLOCK_ARGS)}; if ($?) { ${line(REMOVE_LOCK_ARGS)} }`;
}

/**
 * The commands that change the lock's code in a terminal: see lockDelayCommandLine. pass-cli asks for the new code with
 * the same words as for the current one, so the commands say when it's the new one's turn.
 */
export function lockCodeCommandLine(cliPath: string, seconds: number, platform?: NodeJS.Platform): string {
  const line = (args: readonly string[]) => terminalCommandLine(cliPath, args, platform);
  const create = `Write-Host 'Now enter your new lock code, twice.'; ${line(createLockArgs(seconds))}`;
  return `${line(UNLOCK_ARGS)}; if ($?) { ${line(REMOVE_LOCK_ARGS)}; if ($?) { ${create} } }`;
}
