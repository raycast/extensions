import { Clipboard, LaunchType, launchCommand, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { logger } from "@chrismessina/raycast-logger";
import {
  BufferTooSmallError,
  errorMessage,
  firstLine,
  InvalidPathError,
  isSetupError,
  NotConnectedError,
  NotInstalledError,
  NotRunningError,
} from "./cli-errors";

export type ErrorDetails = {
  title: string;
  description: string;
};

export function getErrorDetails(err: unknown, fallbackTitle = "Something went wrong"): ErrorDetails {
  if (err instanceof NotInstalledError) {
    return { title: "Tailscale isn’t installed", description: "Run Doctor can install it for you." };
  }
  if (err instanceof InvalidPathError) {
    return {
      title: "Can’t find the Tailscale CLI",
      description: "Nothing is at the Tailscale CLI Path set in preferences; Run Doctor can help.",
    };
  }
  if (err instanceof NotRunningError) {
    return { title: "Tailscale isn’t running", description: "Open Tailscale, then try again." };
  }
  if (err instanceof NotConnectedError) {
    return { title: "Not connected to a tailnet", description: "Connect or log in to Tailscale, then try again." };
  }
  if (err instanceof BufferTooSmallError) {
    return {
      title: "Response larger than buffer size",
      description: "Raise the buffer size in the extension preferences.",
    };
  }
  return { title: fallbackTitle, description: firstLine(errorMessage(err)) };
}

export type DoctorLaunchContext = { failure?: { title: string; message: string } };

export async function openDoctor(context?: DoctorLaunchContext): Promise<void> {
  try {
    await launchCommand({ name: "doctor", type: LaunchType.UserInitiated, context });
  } catch (error) {
    await reportLaunchFailure(error, "Couldn’t open Run Doctor");
  }
}

export function openDoctorWithFailure(error: unknown, title: string): Promise<void> {
  return openDoctor({ failure: { title, message: errorMessage(error) } });
}

export async function openCommand(name: string, failureTitle: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await reportLaunchFailure(error, failureTitle);
  }
}

// Usually called from the menu bar or a widget, whose process ends before a toast button can run, so copy now.
async function reportLaunchFailure(error: unknown, title: string): Promise<void> {
  const message = errorMessage(error);
  logger.error(title, error);
  await Clipboard.copy(message);
  await showHUD(`${title}. Error copied to the clipboard`);
}

/** Call while the Raycast window is open; use reportWindowlessFailure otherwise. */
export async function showFailure(error: unknown, fallbackTitle: string): Promise<void> {
  const { title, description } = getErrorDetails(error, fallbackTitle);
  const message = errorMessage(error);
  logger.error(title, error);
  await showFailureToast(message, {
    title,
    message: description,
    primaryAction: { title: "Copy Error", onAction: () => Clipboard.copy(message) },
  });
}

/**
 * A toast shown while the Raycast window is closed turns into a HUD and drops
 * its actions, so failures open Run Doctor instead: setup errors for it to
 * diagnose, anything else to show with Copy Error. Returns the reported title.
 */
export async function reportWindowlessFailure(error: unknown, fallbackTitle: string): Promise<string> {
  const { title } = getErrorDetails(error, fallbackTitle);
  logger.error(title, error);
  await (isSetupError(error) ? openDoctor() : openDoctorWithFailure(error, title));
  return title;
}
