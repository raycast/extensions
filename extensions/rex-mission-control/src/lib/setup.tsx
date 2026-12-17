import {
  Action,
  Clipboard,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";

const REX_DOWNLOAD_URL = "https://blob.superlogical.com/download/rex-app/stable/latest.dmg";
export const REX_APP_STORE_URL = "https://apps.apple.com/us/app/rex-by-superlogical/id6813649254";
export const REX_INSTALL_DOCS_URL = "https://www.superlogical.com/rex/docs/installation";
export const REX_BREW_INSTALL_COMMAND = "brew install --cask rex-app";

/** A failure toast's Copy Error action, which copies the message the toast shows */
export function copyError(error: unknown): Toast.ActionOptions {
  const message = error instanceof Error ? error.message : String(error);
  return { title: "Copy Error", onAction: () => Clipboard.copy(message) };
}

/** A failure toast whose Copy Error action copies the message it shows, with Try Again when given */
export async function showError(error: unknown, title: string, retry?: () => void): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  await showToast({
    style: Toast.Style.Failure,
    title,
    message,
    primaryAction: copyError(message),
    secondaryAction: retry && { title: "Try Again", onAction: retry },
  });
}

/** Opens another of the extension's commands, with a toast if Raycast can't */
export async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showError(error, `Couldn't Open ${title}`);
  }
}

export function RunRexDoctorAction() {
  return (
    <Action title="Run Rex Doctor" icon={Icon.MedicalSupport} onAction={() => openCommand("doctor", "Rex Doctor")} />
  );
}

export function DownloadRexAction() {
  return <Action.OpenInBrowser title="Download Rex" icon={Icon.Download} url={REX_DOWNLOAD_URL} />;
}

export function SetCliPathAction() {
  return <Action title="Set Rex CLI Path" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}
