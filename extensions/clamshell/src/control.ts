import {
  Application,
  getApplications,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import {
  ClamshellState,
  CommandResult,
  EXIT_DONE,
  EXIT_NOT_RUNNING,
  EXIT_REFUSED,
  hasCommand,
  readState,
  runCommand,
} from "./clamshell-command";
import {
  CLAMSHELL_BUNDLE_IDS,
  getRunningClamshellApplications,
} from "./running-applications";

export type Action = "arm" | "disarm" | "toggle" | "status";

const SETAPP_BUNDLE_ID = "com.rathonyi.clamshell-setapp";
export const WEBSITE = "https://clamshell.dev/visit/raycast";

async function openLink(url: string) {
  try {
    await open(url);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open the website",
      message: url,
    });
  }
}

async function failure(title: string, message: string) {
  await showToast({ style: Toast.Style.Failure, title, message });
}

async function showMissingApp() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Clamshell is not installed",
    message: "Get it at clamshell.dev or on Setapp.",
    primaryAction: {
      title: "Get Clamshell",
      onAction: () => openLink(WEBSITE),
    },
  });
}

/**
 * The Clamshell app to talk to: the running one, or the only installed one.
 * Direct, Homebrew and Setapp installs are all found by bundle identifier.
 */
export async function selectClamshellApplication(): Promise<
  Application | undefined
> {
  let running: Application[];
  try {
    running = await getRunningClamshellApplications();
  } catch {
    await failure(
      "Could not check whether Clamshell is running",
      "Try again, or use the Clamshell menu bar icon. Nothing was changed.",
    );
    return undefined;
  }
  if (running.length > 1) {
    await failure(
      "Two Clamshell apps are running",
      "Quit one of them, then try again. Nothing was changed.",
    );
    return undefined;
  }
  if (running[0]) return running[0];

  let installed: Application[];
  try {
    installed = await getApplications();
  } catch {
    await failure(
      "Could not list installed apps",
      "Try again, or use the Clamshell menu bar icon. Nothing was changed.",
    );
    return undefined;
  }
  const candidates = [
    ...new Map(
      installed
        .filter((app) =>
          (CLAMSHELL_BUNDLE_IDS as readonly string[]).includes(
            app.bundleId ?? "",
          ),
        )
        .map((app) => [app.path, app]),
    ).values(),
  ];
  if (candidates.length > 1) {
    await failure(
      "More than one Clamshell is installed",
      "Open the one you want to use, then try again. Nothing was changed.",
    );
    return undefined;
  }
  if (!candidates[0]) {
    await showMissingApp();
    return undefined;
  }
  return candidates[0];
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Turns the command's one printed line into a toast. */
export async function showResult(
  action: "arm" | "disarm",
  result: CommandResult,
) {
  const line = result.line;
  if (result.exitCode === EXIT_DONE) {
    if (line.startsWith("paused")) {
      await showToast({
        style: Toast.Style.Success,
        title: "Clamshell is paused",
        message: "It arms when external displays disconnect.",
      });
    } else if (line.startsWith("restore pending")) {
      await failure(
        "Normal lid sleep is not confirmed yet",
        "Run Disarm Clamshell again.",
      );
    } else if (line === "armed" || line === "already armed") {
      await showToast({
        style: Toast.Style.Success,
        title:
          line === "armed"
            ? "Clamshell is armed"
            : "Clamshell is already armed",
        message: "Your Mac stays awake with the lid closed.",
      });
    } else if (line === "disarmed" || line === "already disarmed") {
      await showToast({
        style: Toast.Style.Success,
        title:
          line === "disarmed"
            ? "Clamshell is disarmed"
            : "Clamshell is already disarmed",
        message: "Your Mac sleeps normally when you close the lid.",
      });
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: "Clamshell answered",
        message: line,
      });
    }
    return;
  }
  if (result.exitCode === EXIT_REFUSED) {
    const reason = line.replace(/^not (armed|disarmed):\s*/, "");
    await failure(
      action === "arm" ? "Clamshell did not arm" : "Clamshell did not disarm",
      capitalize(reason || "Check the Clamshell menu bar icon."),
    );
    return;
  }
  if (result.exitCode === EXIT_NOT_RUNNING && action === "disarm") {
    if (line === "Clamshell is not running") {
      await showToast({
        style: Toast.Style.Success,
        title: "Clamshell is not running",
        message: "There is nothing to disarm.",
      });
      return;
    }
  }
  await failure(
    "No answer from Clamshell",
    line
      ? capitalize(line)
      : "Check the Clamshell menu bar icon, then try again.",
  );
}

const stateText: Record<ClamshellState, { title: string; message: string }> = {
  armed: {
    title: "Clamshell is armed",
    message: "Your Mac stays awake with the lid closed.",
  },
  paused: {
    title: "Clamshell is paused",
    message: "It arms when external displays disconnect.",
  },
  disarmed: {
    title: "Clamshell is disarmed",
    message: "Your Mac sleeps normally when you close the lid.",
  },
  "restore-pending": {
    title: "Normal lid sleep is not confirmed yet",
    message: "Run Disarm Clamshell.",
  },
  "not-running": {
    title: "Clamshell is not running",
    message: "Run Arm Clamshell to start it and arm.",
  },
};

// Clamshell before 2.1 has no command. It still takes the documented URLs,
// which return no result, so the toast only says the request was sent.
async function requestByURL(
  application: Application,
  action: "arm" | "disarm" | "toggle",
) {
  const scheme =
    application.bundleId === SETAPP_BUNDLE_ID
      ? "clamshell-setapp"
      : "clamshell";
  try {
    await open(`${scheme}://${action}`, application);
  } catch {
    await failure(
      "Could not reach Clamshell",
      "Update Clamshell to the latest version, then try again.",
    );
    return;
  }
  await showToast({
    style: Toast.Style.Success,
    title: "Request sent to Clamshell",
    message:
      "Check the Clamshell menu bar icon. Update Clamshell to see the result here.",
  });
}

export async function control(action: Action): Promise<void> {
  const application = await selectClamshellApplication();
  if (!application) return;

  if (!(await hasCommand(application.path))) {
    if (action === "status") {
      await failure(
        "Status needs a newer Clamshell",
        "Update Clamshell to version 2.1 or later.",
      );
      return;
    }
    await requestByURL(application, action);
    return;
  }

  if (action === "status") {
    const { state, result } = await readState(application.path);
    if (!state) {
      await failure(
        "No answer from Clamshell",
        result.line
          ? capitalize(result.line)
          : "Check the Clamshell menu bar icon.",
      );
      return;
    }
    await showToast({
      style:
        state === "restore-pending" ? Toast.Style.Failure : Toast.Style.Success,
      ...stateText[state],
    });
    return;
  }

  let verb: "arm" | "disarm";
  if (action === "toggle") {
    const { state, result } = await readState(application.path);
    if (!state) {
      await failure(
        "No answer from Clamshell",
        result.line
          ? capitalize(result.line)
          : "Check the Clamshell menu bar icon. Nothing was changed.",
      );
      return;
    }
    // Paused counts as armed, and a pending restore needs a disarm.
    verb = state === "disarmed" || state === "not-running" ? "arm" : "disarm";
  } else {
    verb = action;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: verb === "arm" ? "Arming Clamshell" : "Disarming Clamshell",
  });
  const result = await runCommand(application.path, [verb]);
  await toast?.hide?.();
  await showResult(verb, result);
}
