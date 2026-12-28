import { Clipboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** `showFailureToast` offers Report Error or Copy Logs by default; this puts Copy Error first. */
export async function showErrorToast(error: unknown, title: string) {
  const message = error instanceof Error ? error.message : String(error);

  await showFailureToast(error, {
    title,
    primaryAction: { title: "Copy Error", onAction: () => Clipboard.copy(message) },
  });
}
