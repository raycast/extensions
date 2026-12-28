import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { AUDIT_SINCE, listVulnerabilities } from "../mise/audit";
import { listOutdated } from "../mise/outdated";
import {
  isDue,
  readUpdates,
  saveUpdates,
  updatesKey,
  type Check,
  type Failure,
  type OutdatedCounts,
  type Updates,
} from "../mise/updates";
import { atLeast, readVersion } from "../mise/version";
import { loadErrorMessage, removedConfigIn } from "./LoadError";
import { auditOptions, outdatedOptions, readPreferences } from "./preferences";
import { updatesStorage } from "./updatesCache";
import { locateMise } from "./useMise";

// Raycast fails a widget run, and a widget action, that takes 30 seconds. The time to start the widget counts too.
export const DEADLINE_MS = 25_000;

export type LoadedUpdates = { status: "missing" } | { status: "found"; updates: Updates };

export function useUpdates() {
  const abortable = useRef(new AbortController());
  const force = useRef(false);
  const load = () => {
    const forced = force.current;
    force.current = false;
    return loadUpdates(forced, abortable.current.signal);
  };
  const { data, isLoading, revalidate } = usePromise(load, [], { abortable });
  // Returns the promise: Raycast keeps a hidden widget running while one of its actions is.
  const refresh = () => {
    force.current = true;
    return revalidate();
  };
  return { loaded: data, isLoading, refresh };
}

// Runs mise only for a check that is due or forced. Failures come back in the result, so this rejects only
// when `cancel` aborts.
export async function loadUpdates(
  force: boolean,
  cancel: AbortSignal,
  deadlineMs = DEADLINE_MS,
): Promise<LoadedUpdates> {
  const startedAt = Date.now();
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(new Error(`Timed out after ${deadlineMs / 1000} seconds`)), deadlineMs);
  try {
    return await checkUpdates(force, startedAt, cancel, AbortSignal.any([cancel, deadline.signal]));
  } catch (error) {
    if (cancel.aborted) throw error;
    return { status: "found", updates: { outdated: { triedAt: startedAt, failure: describeFailure(error) } } };
  } finally {
    clearTimeout(timer);
  }
}

async function checkUpdates(
  force: boolean,
  startedAt: number,
  cancel: AbortSignal,
  signal: AbortSignal,
): Promise<LoadedUpdates> {
  // The login shell probe takes no signal, and an interactive zsh ignores the SIGTERM its timeout sends.
  const mise = await Promise.race([locateMise(), rejectOnAbort(signal)]);
  if (!("path" in mise)) return { status: "missing" };
  const prefs = readPreferences();
  const key = updatesKey(mise.path, prefs);
  const stored = readUpdates(updatesStorage, key);
  const due = (check: Check<number | OutdatedCounts> | undefined) => force || isDue(check, startedAt);
  if (stored && !due(stored.outdated) && !(stored.vulnerable && due(stored.vulnerable))) {
    return { status: "found", updates: stored };
  }

  // An aborted read gives no version, and without one the audit would be dropped as unsupported.
  const version = (await readVersion({ ...mise, signal })) ?? stored?.version;
  const location = { ...mise, signal, version };
  const begin = <T extends number | OutdatedCounts>(check: Check<T> | undefined): Check<T> =>
    check && !due(check) ? check : { ...check, triedAt: startedAt };
  const begun: Updates = {
    version,
    outdated: begin(stored?.outdated),
    vulnerable: atLeast(version, AUDIT_SINCE) ? begin(stored?.vulnerable) : undefined,
  };
  saveUpdates(updatesStorage, key, startedAt, begun);

  async function finish<T>(check: Check<T>, read: () => Promise<T>): Promise<Check<T>> {
    if (check.triedAt !== startedAt) return check; // `begin` found it wasn't due.
    try {
      return { triedAt: startedAt, last: { at: startedAt, value: await read() } };
    } catch (error) {
      return { ...check, failure: describeFailure(signal.aborted ? signal.reason : error) };
    }
  }
  const [outdated, vulnerable] = await Promise.all([
    finish(begun.outdated, async () => {
      const { tools, unchecked } = await listOutdated(location, outdatedOptions(prefs, location));
      return { outdated: tools.length, unchecked: unchecked.length };
    }),
    begun.vulnerable &&
      finish(begun.vulnerable, async () => (await listVulnerabilities(location, auditOptions(prefs, location))).length),
  ]);
  cancel.throwIfAborted();
  const updates: Updates = { version, outdated, vulnerable };
  saveUpdates(updatesStorage, key, startedAt, updates);
  return { status: "found", updates };
}

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
}

function describeFailure(cause: unknown): Failure {
  const error = cause instanceof Error ? cause : new Error(String(cause));
  return { message: loadErrorMessage(error), removedConfig: removedConfigIn(error) };
}
