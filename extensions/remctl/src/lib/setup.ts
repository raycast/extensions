import { Clipboard, launchCommand, LaunchType, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { INSTALL_URL, RemctlError, resolveRemctl } from "./remctl";

export { INSTALL_URL };
export const DOWNLOAD_URL = "https://github.com/viticci/remctl/releases/latest";
export const SETUP_COMMAND = "remctl onboard";

/**
 * Why the extension can't reach Reminders yet.
 * "install": no RemCTL at the configured path. "setup": RemCTL is there but not ready.
 */
export type SetupProblem = { kind: "install" | "setup"; message: string };

/** A cheap check that runs before a command draws: is RemCTL installed? */
export function installProblem(): SetupProblem | undefined {
  try {
    resolveRemctl();
    return undefined;
  } catch (error) {
    return setupProblemFrom(error);
  }
}

/** Error codes that mean RemCTL is installed but can't reach Reminders yet. */
const SETUP_CODES = new Set([
  "python_missing",
  "reminders_store_unavailable",
  "capability_host_unavailable",
  "capability_host_unhealthy",
  "capability_host_not_installed",
  "host_runtime_invalid",
  "host_signature_invalid",
  "host_signature_check_timeout",
]);

/** Map a RemCTL error to a setup problem, or undefined if it is an ordinary failure. */
export function setupProblemFrom(error: unknown): SetupProblem | undefined {
  if (!(error instanceof RemctlError)) return undefined;
  if (error.code === "remctl_missing") return { kind: "install", message: error.message };
  // A write that may have run is never a setup problem: its warning must reach the user.
  if (/The request may have run/.test(error.message)) return undefined;
  return SETUP_CODES.has(error.code ?? "") ? { kind: "setup", message: error.message } : undefined;
}

/** Open another command of this extension, explaining the failure if it's turned off in Raycast. */
export async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: `Couldn't open ${title}`,
      message: `Turn on “${title}” in Raycast Settings → Extensions → RemCTL.`,
    });
  }
}

/** For commands without a view: open the install screen if RemCTL is missing. Returns true if it did. */
export async function openSetupIfMissing() {
  const problem = installProblem();
  if (!problem) return false;
  try {
    await launchCommand({ name: "remctl-status", type: LaunchType.UserInitiated });
  } catch {
    // RemCTL Status is turned off in Raycast: fall back to a toast with the link.
    await showFailure("RemCTL isn't installed", new RemctlError(problem.message, "remctl_missing"));
  }
  return true;
}

/** The failure toast for no-view commands, with a way forward when RemCTL is missing or not set up. */
export async function showFailure(title: string, error: unknown) {
  const problem = setupProblemFrom(error);
  if (problem?.kind === "install") {
    await showFailureToast(error, {
      title: "RemCTL isn't installed",
      message: "This extension needs the free RemCTL app.",
      primaryAction: { title: "Install RemCTL", onAction: () => open(INSTALL_URL) },
    });
  } else if (problem) {
    await showFailureToast(error, {
      title: "Finish setting up RemCTL",
      message: problem.message,
      primaryAction: {
        title: `Copy "${SETUP_COMMAND}"`,
        onAction: () => Clipboard.copy(SETUP_COMMAND),
      },
    });
  } else {
    await showFailureToast(error, { title });
  }
}
