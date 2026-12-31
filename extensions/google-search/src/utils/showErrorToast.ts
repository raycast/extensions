import { Clipboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function showErrorToast(title: string, error: unknown) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  await showFailureToast(errorMessage, {
    title,
    primaryAction: {
      title: "Copy Error",
      onAction: (toast) => {
        Clipboard.copy(errorMessage);
        toast.hide();
      },
    },
  });
}
