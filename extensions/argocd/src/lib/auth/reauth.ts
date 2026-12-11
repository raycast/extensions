/**
 * Decides which instance, if any, gets its sign-in started without a click.
 *
 * Only a session that existed and lapsed qualifies: the operator already chose to log in to
 * that instance, so running the same browser flow again is what they would do anyway. An
 * instance with no session at all, or one in token mode, is left to the explicit action.
 *
 * One instance at a time, because every browser login listens on the same loopback port, and
 * each instance once per command run, so a sign-in that is abandoned or refused does not
 * reopen the browser in a loop.
 */

import type { ArgoInstance } from "../config/instances";
import { AuthError } from "./provider";

export interface InstanceFailure {
  instance: ArgoInstance;
  error: Error | undefined;
}

export function nextAutoLogin(
  failures: readonly InstanceFailure[],
  attempted: ReadonlySet<string>,
): ArgoInstance | undefined {
  return failures.find(
    ({ instance, error }) =>
      error instanceof AuthError && error.expired && instance.authMode !== "token" && !attempted.has(instance.id),
  )?.instance;
}
