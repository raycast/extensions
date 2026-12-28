import { Clipboard, Keyboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { describeSearchError, getErrorDetail } from "./api";

export async function showError(error: unknown, title: string, message?: string) {
  const detail = error instanceof Error ? getErrorDetail(error) : String(error);
  await showFailureToast(error, {
    title,
    message,
    primaryAction: {
      title: "Copy Error",
      shortcut: Keyboard.Shortcut.Common.Copy,
      onAction: () => Clipboard.copy(detail),
    },
  });
}

export async function showSearchError(error: Error) {
  const { title, message } = describeSearchError(error);
  await showError(error, title, message);
}
