import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import { promisify } from "util";
import { ActionPlan } from "./actions";
import { OPEN_BIN } from "./constants";
import { isRunning, SetupError } from "./setup";
import { keystrokeScript } from "./shortcuts";

const execFileAsync = promisify(execFile);

/** The action cannot run in the app's current setup; `message` says what to change. */
export class ActionUnavailableError extends Error {
  constructor(hint: string) {
    super(hint);
    this.name = "ActionUnavailableError";
  }
}

/** Whether an osascript failure is macOS refusing synthetic key presses. */
export function isAccessibilityDenial(output: string): boolean {
  return (
    output.includes("not allowed to send keystrokes") ||
    output.includes("(1002)") ||
    output.includes("not allowed assistive access") ||
    output.includes("(-1719)") ||
    output.includes("(-25211)")
  );
}

async function pressShortcut(script: string): Promise<void> {
  try {
    await runAppleScript(script, [], { timeout: 10000 });
  } catch (error) {
    const output = error instanceof Error ? error.message : String(error);
    if (isAccessibilityDenial(output)) throw new SetupError("accessibility");
    throw error;
  }
}

/**
 * Fails when a plan cannot start as things stand. Callers run this while their
 * window is still open, so the reason and its fix are shown in full.
 */
export async function checkPlan(plan: ActionPlan): Promise<void> {
  if (plan.channel === "unavailable") {
    throw new ActionUnavailableError(plan.hint);
  }
  // A link starts Vorssaint when needed; a shortcut only reaches a running app.
  if (plan.channel === "shortcut" && !(await isRunning())) {
    throw new SetupError("not-running");
  }
}

/** Carries out a plan. */
export async function runPlan(plan: ActionPlan): Promise<void> {
  await checkPlan(plan);
  switch (plan.channel) {
    case "unavailable":
      return;
    case "link":
      await execFileAsync(OPEN_BIN, ["-g", plan.url], { timeout: 5000 });
      return;
    case "shortcut":
      await pressShortcut(keystrokeScript(plan.shortcut));
      return;
  }
}
