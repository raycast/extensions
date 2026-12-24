import { isDownloadRunning, stopRunningDownloads } from "../lib/download-session.js";
import { Action, Alert, Icon, Keyboard, LaunchType, Toast, confirmAlert, launchCommand, showToast } from "@raycast/api";

/** Opens Chat About Link from the form, the preview, the live view and the history. */
export const CHAT_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "a" },
  Windows: { modifiers: ["ctrl", "shift"], key: "a" },
};

/**
 * Chat About Link for `url`, opened as its own command rather than pushed on
 * top of the current one: the chat's settings (engine, models, transcript
 * language, images) live on that command, and only it can read them.
 */
export function ChatAboutLinkAction({ url }: { url: string }) {
  return (
    <Action
      title="Chat About Link"
      icon={Icon.SpeechBubbleActive}
      shortcut={CHAT_SHORTCUT}
      onAction={() => openLinkChat(url)}
    />
  );
}

export async function confirmCommandChange(target: string) {
  if (isDownloadRunning()) {
    const stop = await confirmAlert({
      title: "Stop the Download?",
      message: `Opening ${target} replaces this command and stops the running download.`,
      icon: Icon.ExclamationMark,
      primaryAction: { title: "Stop and Continue", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Downloading" },
    });
    if (!stop) return false;
  }
  // Stopped here, not left to the command closing: Raycast can unload it
  // without unmounting the form, and yt-dlp would then run on to the end.
  await stopRunningDownloads();
  return true;
}

export async function openLinkChat(url: string) {
  if (!(await confirmCommandChange("Chat About Link"))) return;
  await launchCommand({ name: "chat-link", type: LaunchType.UserInitiated, context: { url } }).catch((error) =>
    showToast({
      style: Toast.Style.Failure,
      title: "Couldn't open Chat About Link",
      message: error instanceof Error ? error.message : String(error),
    }),
  );
}
