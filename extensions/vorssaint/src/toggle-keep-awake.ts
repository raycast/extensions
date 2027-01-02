import { showHUD } from "@raycast/api";
import { KEEP_AWAKE_ACTION, planAction } from "./lib/actions";
import { readDefaults } from "./lib/defaults";
import { loadEnvironment } from "./lib/environment";
import { showFailure } from "./lib/feedback";
import {
  describeSession,
  KeepAwakeSession,
  readKeepAwakeSession,
  sameSession,
} from "./lib/keep-awake";
import { runPlan } from "./lib/run";

const POLL_INTERVAL_MS = 200;
const POLL_TIMEOUT_MS = 2500;

/** Waits for Vorssaint to record the new session state; undefined when it never changes. */
async function waitForChange(
  before: KeepAwakeSession,
): Promise<KeepAwakeSession | undefined> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const current = readKeepAwakeSession(await readDefaults());
    if (!sameSession(before, current)) return current;
  }
  return undefined;
}

export default async function main() {
  try {
    const environment = await loadEnvironment();
    const before = readKeepAwakeSession(environment.defaults);
    await runPlan(planAction(KEEP_AWAKE_ACTION, environment));

    // Only a state Vorssaint has recorded is reported as on or off. A session
    // started by an automation rule leaves no record, so its end looks like
    // "no change" and gets the neutral message.
    const after = await waitForChange(before);
    await showHUD(after ? describeSession(after) : "Keep Awake Toggle Sent");
  } catch (error) {
    await showFailure("Could Not Toggle Keep Awake", error);
  }
}
