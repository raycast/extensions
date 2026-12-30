import {
  Alert,
  confirmAlert,
  Clipboard,
  closeMainWindow,
  environment,
  type HUDAction,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { runMise, type RunResult } from "../mise/exec";
import type { MiseLocation } from "../mise/locate";
import {
  failureMessage,
  parseProgressLine,
  SIGNER_GUIDE,
  signerChange,
  type Caveat,
  type MiseOperation,
  type Retry,
} from "../mise/operations";
import { removedConfigError, removedConfigSummary } from "../mise/removed";
import { missingInstalls, reviewUpgrade, type UpgradeIssue } from "../mise/upgradeRepair";
import { readPreferences } from "./preferences";
import { forgetUpdates } from "./updatesCache";
import { resolveMiseFromRaycast } from "./useMise";

let running = false;

// `fix` takes the place of a retry: an action that lets the user fix what made mise fail.
type Outcome = {
  style: Toast.Style;
  title: string;
  message?: string;
  logs?: string;
  next?: Retry;
  fix?: Toast.ActionOptions;
  issue?: UpgradeIssue;
};

// Resolves with mise's output once it has run, or undefined when it never started.
export async function runOperation(
  location: MiseLocation,
  op: MiseOperation,
  onChange?: () => void,
): Promise<RunResult | undefined> {
  if (running) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Already running",
      message: "Wait for the current mise command",
    });
    return undefined;
  }
  running = true;
  const { closeAfterAction } = readPreferences();
  if (closeAfterAction) await closeMainWindow({ clearRootSearch: false });
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: op.title,
    primaryAction: { title: "Cancel", onAction: () => controller.abort() },
  });
  let summary: string | undefined;
  let outcome: Outcome;
  let result: RunResult | undefined;
  // mise ran to the end. That can still be shown as a failure, when it left undone what was asked.
  let finished = false;
  const runStep = (args: string[]) =>
    runMise(location, args, {
      signal: controller.signal,
      onLine: (line) => {
        const progress = parseProgressLine(line);
        if (!progress) return;
        if (progress.kind === "summary" && args[0] === "upgrade") {
          // Looking up versions ends with a summary too, "resolved 1 tool in 1ms".
          if (!progress.message.startsWith("resolved ")) toast.message = "Finishing upgrade…";
          return;
        }
        if (progress.kind === "summary") summary = progress.message;
        toast.message = progress.message;
      },
    });
  try {
    result = await runStep(op.args);
    const configured = result;
    let warning = configured.code === 1 ? partialFailure(op, configured.stderr) : undefined;
    let failed = configured.code !== 0 && !warning;
    const stderrs = [configured.stderr];
    for (const args of op.andThen ?? []) {
      if (controller.signal.aborted || failed) break;
      result = await runStep(args);
      stderrs.push(result.stderr);
      failed = result.code !== 0;
    }
    if (controller.signal.aborted) outcome = { style: Toast.Style.Failure, title: "Cancelled", message: op.title };
    else if (!failed) {
      finished = true;
      // The later steps can add to what the first one left undone.
      if (warning) warning = partialFailure(op, stderrs.join("\n")) ?? warning;
      outcome = warning ?? success(op, stderrs.join("\n"), summary);
      // Only an upgrade of everything has a partialFailure. It can have upgraded the rest despite a caveat.
      if (op.args[0] === "upgrade" && op.args.includes("--global") && (!outcome.logs || op.partialFailure)) {
        outcome = await verifyUpgrade(location, configured, outcome);
      }
    } else outcome = failure(op, result.stderr);
    if (warning && outcome !== warning && !controller.signal.aborted) {
      outcome.message = [outcome.message, warning.title].filter(Boolean).join(" · ");
      outcome.logs = [warning.logs, outcome.logs].join("\n");
    }
  } catch (error) {
    outcome = failure(op, error instanceof Error ? error.message : String(error));
  } finally {
    running = false;
    forgetUpdates();
  }
  await toast.hide();
  const issue = op.args[0] === "upgrade" && outcome.issue;
  if (issue) outcome.fix = { title: "Review Repair", onAction: () => reviewAndRetry(location, issue, op, onChange) };
  if (closeAfterAction) await showOutcomeHUD(outcome);
  else {
    const retry = outcome.next ?? (outcome.logs === undefined ? undefined : op.retry?.(outcome.logs));
    const { fix, style, title, message } = outcome;
    const first = retry ? retryAction(location, retry, onChange) : fix;
    await showToast({
      style,
      title,
      message,
      primaryAction: first ?? copyLogs(outcome.logs),
      secondaryAction: first ? copyLogs(outcome.logs) : undefined,
    });
  }
  // An upgrade can install tools before a later lockfile write fails.
  if (finished || (op.args[0] === "upgrade" && result)) onChange?.();
  // A no-view command takes its toast with it on exit. A successful last step can
  // still leave a skills warning or a verification failure with logs to copy.
  if (
    !closeAfterAction &&
    environment.entryPointMode === "no-view" &&
    (outcome.style === Toast.Style.Failure || outcome.logs !== undefined)
  ) {
    await new Promise<void>((resolve) => setTimeout(resolve, 3000));
  }
  return result;
}

async function verifyUpgrade(location: MiseLocation, configured: RunResult, completed: Outcome): Promise<Outcome> {
  let installs;
  try {
    installs = await missingInstalls(location);
  } catch (error) {
    const logs = error instanceof Error ? error.message : String(error);
    return {
      style: Toast.Style.Failure,
      title: "Upgrade finished but verification failed",
      message: failureMessage(logs),
      logs,
    };
  }
  const report = configured.stdout + "\n" + configured.stderr;
  const lines = report.split("\n").map((line) => line.trim());
  const missing = installs.find(({ name, version }) =>
    lines.some((line) => line.startsWith(name + " ") && line.endsWith("→ " + version)),
  );
  if (missing)
    return {
      style: Toast.Style.Failure,
      title: "Upgrade incomplete",
      message: `${missing.name}@${missing.version} is locked but missing`,
      issue: missing,
      logs: report,
    };
  return completed;
}

// Only Copy Logs goes on the HUD: the window is closed, so a repair, fix or retry that needs a
// confirmation or a refreshed view stays on the toast path. A background launch rejects any
// HUD action, so the message is shown plain instead.
async function showOutcomeHUD(outcome: Outcome) {
  const title = hudTitle(outcome);
  const primaryAction = copyLogs(outcome.logs);
  if (!primaryAction) return showHUD(title);
  try {
    await showHUD(title, { primaryAction });
  } catch {
    await showHUD(title);
  }
}

// A HUD is one line, so anything other than a plain success carries its message:
// the fix for a removed config form, the error, or what a partial success left undone.
function hudTitle({ style, title, message, logs, issue }: Outcome): string {
  if (issue) return `${message} Open Show Outdated Tools → Review Upgrade Repair`;
  const plainSuccess = style === Toast.Style.Success && logs === undefined;
  return message && !plainSuccess ? `${title}: ${message}` : title;
}

function success(op: MiseOperation, stderr: string, summary: string | undefined): Outcome {
  const caveat = op.caveat?.(stderr);
  if (!caveat) return { style: Toast.Style.Success, title: op.successTitle, message: summary };
  return caveatOutcome(caveat, stderr);
}

// The main work is done, so the view refreshes; the toast names what was left undone.
function partialFailure(op: MiseOperation, stderr: string): Outcome | undefined {
  const caveat = op.partialFailure?.(stderr);
  return caveat && caveatOutcome(caveat, stderr);
}

function caveatOutcome(caveat: Caveat, stderr: string): Outcome {
  const { title, message, failed, next } = caveat;
  return { style: failed ? Toast.Style.Failure : Toast.Style.Success, title, message, logs: stderr, next };
}

function failure(op: MiseOperation, logs: string): Outcome {
  const signer = signerChange(logs);
  if (signer) {
    return {
      style: Toast.Style.Failure,
      title: op.failureTitle,
      message: failureMessage(logs),
      issue: signer,
      logs,
      fix: { title: "Review Signer Changes", onAction: () => open(SIGNER_GUIDE) },
    };
  }
  const removed = removedConfigError(logs);
  if (!removed) return { style: Toast.Style.Failure, title: op.failureTitle, message: failureMessage(logs), logs };
  return {
    style: Toast.Style.Failure,
    title: op.failureTitle,
    message: removedConfigSummary(removed),
    logs,
    fix: { title: "Open Config File", onAction: () => open(removed.configFile) },
  };
}

export async function reviewAndRetry(
  location: MiseLocation,
  issue: UpgradeIssue,
  op: MiseOperation,
  onChange?: () => void,
) {
  if (running) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Already running",
      message: "Wait for the current mise command",
    });
    return;
  }
  running = true;
  let retry: MiseOperation | undefined;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Checking ${issue.name}…` });
  try {
    const repair = await reviewUpgrade(location, issue, op);
    const accepted = await confirmAlert({
      title: repair.title,
      message: repair.message,
      primaryAction: { title: repair.action, style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!accepted) return;
    toast.title = `Repairing ${issue.name}…`;
    retry = await repair.apply();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not repair upgrade",
      message,
      primaryAction: copyLogs(message),
      secondaryAction: issue.previous ? { title: "Open Signer Guide", onAction: () => open(SIGNER_GUIDE) } : undefined,
    });
  } finally {
    running = false;
    await toast.hide();
  }
  if (retry) await runOperation(location, retry, onChange);
}

function retryAction(location: MiseLocation, retry: Retry, onChange?: () => void): Toast.ActionOptions {
  return { title: retry.title, onAction: () => void runOperation(location, retry.op, onChange) };
}

function copyLogs(logs: string | undefined): HUDAction | undefined {
  return logs === undefined ? undefined : { title: "Copy Logs", onAction: () => Clipboard.copy(logs) };
}

// `op` is built from the resolved location, since flags such as --global depend on the mise version.
export async function runOperationWithoutView(
  op: (location: MiseLocation) => MiseOperation | Promise<MiseOperation>,
  onChange?: () => void,
): Promise<void> {
  const mise = await resolveMiseFromRaycast();
  if (!("path" in mise)) {
    await showHUD("mise not found — set Mise Path in preferences");
    return;
  }
  let operation: MiseOperation;
  try {
    operation = await op(mise);
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
    return;
  }
  await runOperation(mise, operation, onChange);
}
