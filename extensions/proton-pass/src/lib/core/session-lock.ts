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

async function removeLock(command: CommandDescriptor, code: string, options: UnlockOptions): Promise<LockStep> {
  const run = await typeCode(command, REMOVE_LOCK_ARGS, code, options);
  return lockStep(run, code, "Session lock removed successfully");
}

async function addLock(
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
  const { error, mayBeDone } = await addLock(command, code, seconds, options);
  if (!error || (mayBeDone && !isEnded(error) && (await hasLock(command, options)))) return;
  throw error;
}

/**
 * Changes how long the session may stay unused before it locks. pass-cli has no command for it: the lock is removed,
 * which checks its code, then created again with the same code. A locked session is unlocked first; pass-cli asks
 * nothing for one that isn't. Rejects when the lock is still as it was.
 */
export async function changeLockDelay(
  command: CommandDescriptor,
  code: string,
  seconds: number,
  options: UnlockOptions = {},
): Promise<LockChange> {
  await unlockSession(command, code, options);

  const removal = await removeLock(command, code, options);
  if (removal.error) {
    // Without a lock already, nothing has checked the code: a typo in it would become the new code.
    const isDone = removal.mayBeDone && !isEnded(removal.error) && (await hasLock(command, options)) === false;
    if (!isDone) throw removal.error;
  }

  const creation = await addLock(command, code, seconds, options);
  if (!creation.error) return { state: "changed" };
  if (isEnded(creation.error)) throw creation.error;
  if (await hasLock(command, options)) {
    if (creation.mayBeDone) return { state: "changed" };
    throw creation.error;
  }
  return { state: "lock_removed", reason: creation.error };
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
