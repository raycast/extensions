import { showHUD, showToast, Toast } from "@raycast/api";
import { createNordPassClient } from "./lib/create-client";
import { NordPassCliError } from "./lib/types";

export default async function LockVaultCommand() {
  try {
    const { client } = createNordPassClient();
    await client.lock();
    await showHUD("NordPass vault locked");
  } catch (error) {
    if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
      await showHUD("NordPass vault is already locked");
      return;
    }
    if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Not signed in to NordPass CLI",
        message: "Run `np signin`",
      });
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to lock NordPass vault",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
