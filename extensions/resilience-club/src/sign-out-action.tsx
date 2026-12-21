import { Action, Alert, confirmAlert, Icon, popToRoot, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { revokeToken } from "./api";
import { removeCachedData, removeLocalTokens } from "./oauth";

export default function SignOutAction() {
  async function onSignOut() {
    const confirmed = await confirmAlert({
      message: "You can connect your account again the next time you open a command.",
      primaryAction: { style: Alert.ActionStyle.Destructive, title: "Sign out" },
      title: "Sign out of Resilience Club?",
    });

    if (!confirmed) {
      return;
    }

    const isRevoked = await revokeToken()
      .then(() => true)
      .catch(() => false);

    await removeLocalTokens();
    await removeCachedData();
    await updateCommandMetadata({ subtitle: null });

    if (!isRevoked) {
      await showToast({
        message: "Resilience Club could not be reached. Remove Raycast in Settings → Connected apps on the website.",
        style: Toast.Style.Failure,
        title: "Signed out on this Mac only",
      });
    }

    await popToRoot();
  }

  return <Action icon={Icon.Logout} onAction={onSignOut} style={Action.Style.Destructive} title="Sign out" />;
}
