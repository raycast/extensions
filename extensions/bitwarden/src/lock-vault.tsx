import { showToast, Toast } from "@raycast/api";
import { Bitwarden } from "~/api/bitwarden";
import { VAULT_LOCK_MESSAGES } from "~/constants/general";
import { cleanupPostLock } from "~/context/session";
import { SessionStorage } from "~/context/session/utils";
import { CLILaunchError, getDisplayableErrorMessage } from "~/utils/errors";

async function lockVaultCommand() {
  const toast = await showToast(Toast.Style.Animated, "Locking vault...", "Please wait");
  try {
    const [token] = await SessionStorage.getSavedSession();
    if (!token) {
      toast.style = Toast.Style.Failure;
      toast.title = "No session found";
      toast.message = "Already locked or not logged in";
      return;
    }

    const bitwarden = await new Bitwarden(toast).initialize();

    const { error } = await bitwarden.withSession(token).lock({ reason: VAULT_LOCK_MESSAGES.MANUAL });
    // Other returned errors mean that there is no active session left, so the vault is already inaccessible
    if (error instanceof CLILaunchError) throw error;
    await cleanupPostLock();

    toast.style = Toast.Style.Success;
    toast.title = "Vault successfully locked";
    toast.message = undefined;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to lock vault";
    toast.message = getDisplayableErrorMessage(error);
  }
}

export default lockVaultCommand;
