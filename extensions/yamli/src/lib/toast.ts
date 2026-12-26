import { showFailureToast } from "@raycast/utils";

/** With `retry`, the toast has a button for it. */
export async function showFailure(title: string, error: unknown, retry?: () => void): Promise<void> {
  await showFailureToast(error, {
    title,
    ...(retry && {
      primaryAction: {
        title: "Retry",
        onAction(toast) {
          void toast.hide();
          retry();
        },
      },
    }),
  });
}
