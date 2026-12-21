import { Toast } from "@raycast/api";
import { type ReactNode, useEffect } from "react";
import Downloads from "../downloads.js";

// Raycast hides the current toast when a view is pushed, so a view that opens
// with something to say shows its toast once it is there.
export function WithToast({ show, children }: { show: () => Promise<unknown>; children: ReactNode }) {
  useEffect(() => {
    void show();
  }, []);
  return children;
}

// Download History for a batch that just started, with the toast that says so.
export function batchHistory(batchId: string, options: Omit<Toast.Options, "style">, onNewDownload: () => void) {
  const toast = new Toast({ ...options, style: Toast.Style.Success });
  return (
    <WithToast show={() => toast.show()}>
      <Downloads batchId={batchId} onNewDownload={onNewDownload} />
    </WithToast>
  );
}
