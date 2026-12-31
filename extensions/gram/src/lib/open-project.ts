import { popToRoot, PopToRootType, type closeMainWindow } from "@raycast/api";

export async function openProject(open: () => Promise<void>, close: typeof closeMainWindow): Promise<void> {
  // Keep the command alive while the CLI starts, even when Raycast normally pops to root on close.
  await Promise.all([
    open(),
    close({ popToRootType: PopToRootType.Suspended }).catch(() => {
      // The project can still open successfully; failing to dismiss Raycast is non-fatal.
    }),
  ]);
  await popToRoot().catch((error) => {
    // Gram already launched; avoid reporting navigation errors as workspace open failures.
    console.error("Failed to pop to root after opening project:", error);
  });
}
