import { Alert, Icon, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { Bitwarden } from "~/api/bitwarden";
import { cleanupPostLogout } from "~/context/session";
import { CLILaunchError, NotLoggedInError, getDisplayableErrorMessage } from "~/utils/errors";

async function logoutVaultCommand() {
  let logoutError: unknown;

  try {
    const hasConfirmed = await confirmAlert({
      title: "Logout From Bitwarden Vault",
      message: "Are you sure you want to logout from your current vault account?",
      icon: Icon.Logout,
      primaryAction: { title: "Confirm", style: Alert.ActionStyle.Destructive },
    });

    if (!hasConfirmed) return;

    const toast = await showToast(Toast.Style.Animated, "Logging out...");
    const bitwarden = await new Bitwarden(toast).initialize();
    const { error } = await bitwarden.logout();

    if (error instanceof NotLoggedInError) {
      toast.style = Toast.Style.Failure;
      toast.title = "No session found";
      toast.message = "You are not logged in";
      return;
    }
    if (error instanceof CLILaunchError) throw error;
  } catch (error) {
    logoutError = error;
  }

  try {
    // Clear the local session even if the CLI failed to log out
    await cleanupPostLogout();
    if (logoutError) throw logoutError;
    await showToast(Toast.Style.Success, "Successfully logged out");
  } catch (error) {
    await showFailureToast(error, {
      title: "Failed to logout from vault",
      message: getDisplayableErrorMessage(error),
    });
  }
}

export default logoutVaultCommand;
