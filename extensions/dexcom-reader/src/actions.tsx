import {
  ActionPanel,
  Action,
  showToast,
  openCommandPreferences,
  getPreferenceValues,
} from "@raycast/api";
import { forgetSession } from "./api/auth";

interface UpdateCredentialsActionProps {
  fetchData: () => void;
}

export function UpdateCredentialsAction({
  fetchData,
}: UpdateCredentialsActionProps) {
  function clearSessionId() {
    const { accountName, isNorthAmerica } = getPreferenceValues<Preferences>();
    forgetSession(accountName, isNorthAmerica);
    openCommandPreferences();
    showToast({
      title: "Session ID cleared",
      message: "Please update your credentials",
    });
  }

  // The list shows its loading bar while it refreshes, and a toast if that fails.
  function refreshData() {
    fetchData();
  }

  return (
    <ActionPanel>
      <Action title="Refresh" onAction={refreshData} />
      <Action title="Update Credentials" onAction={clearSessionId} />
    </ActionPanel>
  );
}
