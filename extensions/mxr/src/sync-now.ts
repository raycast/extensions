import { showHUD } from "@raycast/api";
import { BridgeError, resetSessionTarget } from "./bridge/client";
import { syncMailNow } from "./bridge/mail";
import { message } from "./components/previewed";

export default async function SyncNowCommand() {
  resetSessionTarget();
  try {
    await showHUD("Syncing mail…");
    const result = await syncMailNow();
    if (result.outcome === "synced") {
      await showHUD("Mail synced");
      return;
    }
    if (result.outcome === "no_accounts") {
      await showHUD("No enabled accounts to sync");
      return;
    }
    if (result.outcome === "still_running") {
      await showHUD(
        result.failures.length > 0
          ? `Sync still running, some accounts failed: ${result.failures.join(", ")}`
          : "Sync still running in the background",
      );
      return;
    }
    if (result.outcome === "partial") {
      await showHUD(`Some accounts could not sync: ${result.failures.join(", ")}`);
      return;
    }
    await showHUD(`Sync failed: ${result.failures.join(", ")}`);
  } catch (failure) {
    await showHUD(
      failure instanceof BridgeError &&
        !failure.remote &&
        (failure.status === 404 || failure.status === 405 || failure.status === 426)
        ? "Update mxr to the latest version to sync all accounts"
        : message(failure),
    );
  }
}
