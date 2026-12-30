import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { ConnectView } from "./components/ConnectView";
import {
  BASE_URL,
  clearStoredApiKey,
  fetchAccount,
  PRO_TRIAL_URL,
  resolveApiKey,
  STARTER_PACK_URL,
} from "./lib/suprsonic";

export default function AccountStatusCommand() {
  const {
    data: state,
    isLoading,
    error,
    revalidate,
  } = usePromise(async () => {
    const key = await resolveApiKey();
    if (!key) return { connected: false as const };
    const account = await fetchAccount(key);
    if (!account) return { connected: false as const, invalid: true };
    return { connected: true as const, account };
  }, []);

  if (isLoading) return <Detail isLoading />;
  if (error || !state) {
    return (
      <Detail
        markdown="Could not load your Suprsonic account. Check your connection and try again."
        actions={
          <ActionPanel>
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  }
  if (!state.connected) {
    return <ConnectView onConnected={revalidate} />;
  }

  const acct = state.account;
  const credits =
    typeof acct?.credits === "number"
      ? acct.credits.toLocaleString("en-US")
      : "Unavailable";
  const markdown = [
    "# Suprsonic Account",
    "",
    `- **Account:** ${acct?.email || "Connected"}`,
    `- **Plan:** ${acct?.plan || "Unavailable"}`,
    `- **Credits Remaining:** ${credits}`,
    "",
    "Failed API calls cost 0 credits. Your key also works in the Suprsonic Homebrew CLI, VS Code extension, and Hosted MCP server (`https://suprsonic.ai/v1/mcp`).",
  ].join("\n");

  async function handleSignOut() {
    const confirmed = await confirmAlert({
      title: "Sign Out of Suprsonic?",
      message:
        "Disconnects your Suprsonic account in Raycast without modifying your local CLI key file.",
      primaryAction: {
        title: "Sign Out",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    try {
      const { hasPreferenceKey } = await clearStoredApiKey();
      const remaining = await resolveApiKey();
      if (hasPreferenceKey || remaining) {
        await showToast({
          style: Toast.Style.Animated,
          title: "Clear API Key in Preferences to finish signing out",
          message:
            "Raycast has disconnected browser sign-in. Your CLI file is unchanged.",
        });
        await openExtensionPreferences();
        revalidate();
        return;
      }
      await showToast({
        style: Toast.Style.Success,
        title: "Signed out of Suprsonic",
      });
      revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Could not sign out" });
    }
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Balance"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action.OpenInBrowser
            title="Start Free 7-Day Pro Trial ($0 Today)"
            icon={Icon.Stars}
            url={PRO_TRIAL_URL}
          />
          <Action.OpenInBrowser
            title="Buy 500 Credits ($9 Once)"
            icon={Icon.CreditCard}
            url={STARTER_PACK_URL}
          />
          <Action.OpenInBrowser
            title="Open Suprsonic API Dashboard"
            icon={Icon.Globe}
            url={`${BASE_URL}/app/api`}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
          <Action
            title="Sign out"
            icon={Icon.Logout}
            style={Action.Style.Destructive}
            onAction={handleSignOut}
          />
        </ActionPanel>
      }
    />
  );
}
