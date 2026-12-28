import { showHUD, showToast, Toast } from "@raycast/api";
import { createNordPassClient } from "./lib/create-client";
import { NordPassCliError } from "./lib/types";

export default async function SyncVaultCommand() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Syncing NordPass vault..." });
  try {
    const { client } = createNordPassClient();
    await client.sync();
    await toast.hide();
    await showHUD("NordPass vault synced");
  } catch (error) {
    if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
      toast.style = Toast.Style.Failure;
      toast.title = "Vault is locked";
      toast.message = "Unlock your vault via Search Vault first.";
      return;
    }
    if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
      toast.style = Toast.Style.Failure;
      toast.title = "Not signed in to NordPass CLI";
      toast.message = "Run `np signin` in Terminal first.";
      return;
    }
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to sync NordPass vault";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
