import { Action, ActionPanel, Alert, Icon, Toast, confirmAlert, popToRoot, showToast } from "@raycast/api";
import { Shortcuts } from "../lib/shortcuts";
import { signOut } from "../oauth/client";

/** "Open in Web App" — deep-links to the entity's page in the web app. */
export function OpenInWebAppAction(props: { url: string; title?: string }) {
  return (
    <Action.OpenInBrowser
      title={props.title ?? "Open in Web App"}
      icon={Icon.Globe}
      url={props.url}
      // Raycast auto-assigns ⌘↵ to the second primary-section action; no explicit
      // shortcut here (⌘↵ is a reserved shortcut and would be flagged/ignored).
    />
  );
}

/** Destructive "Sign Out" — confirms, revokes the token server-side, clears it locally, and pops to root. */
export function SignOutAction() {
  async function handleSignOut() {
    const confirmed = await confirmAlert({
      title: "Sign Out of Expiration Reminder?",
      message:
        "This signs you out on this device and revokes the access token on the Expiration Reminder server. You'll need to connect again to use the extension.",
      icon: Icon.Logout,
      primaryAction: { title: "Sign Out", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await signOut();
    await showToast({ style: Toast.Style.Success, title: "Signed out" });
    await popToRoot({ clearSearchBar: true });
  }

  return (
    <Action
      // Store review (ENG-2956) asked for "Sign Out". @raycast/prefer-title-case lowercases
      // "out" and its --fix would revert this, so pin it explicitly.
      // eslint-disable-next-line @raycast/prefer-title-case
      title="Sign Out"
      style={Action.Style.Destructive}
      icon={Icon.Logout}
      shortcut={Shortcuts.signOut}
      onAction={handleSignOut}
    />
  );
}

/**
 * Shared trailing section for every command's ActionPanel: Sign Out plus any
 * extra actions (e.g. a "Reconnect" flow). Kept in one place so behavior stays
 * consistent across all commands (PRD §6.11).
 */
export function AccountActions() {
  return (
    <ActionPanel.Section title="Account">
      <SignOutAction />
    </ActionPanel.Section>
  );
}
