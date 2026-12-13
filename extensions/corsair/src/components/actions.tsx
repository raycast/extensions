import { Action, ActionPanel, Alert, Cache, Icon, Keyboard, confirmAlert, popToRoot, showHUD } from "@raycast/api";

import { hubLinks } from "../lib/apps";
import { signOut } from "../lib/oauth";

export function SignOutAction() {
  return (
    <Action
      title="Sign out of Corsair"
      icon={Icon.Logout}
      style={Action.Style.Destructive}
      onAction={async () => {
        const ok = await confirmAlert({
          title: "Sign out of Corsair?",
          message: "Commands will ask you to sign in again. Raycast AI keeps its own sign-in.",
          primaryAction: { title: "Sign Out", style: Alert.ActionStyle.Destructive },
        });
        if (!ok) return;
        await signOut();
        // Cached results belong to the account that signed out.
        new Cache().clear();
        await showHUD("Signed out of Corsair");
        await popToRoot({ clearSearchBar: true });
      }}
    />
  );
}

/** The section every Corsair view ends with. */
export function CorsairSection({ onRefresh }: { onRefresh?: () => void }) {
  return (
    <ActionPanel.Section title="Corsair">
      {onRefresh && (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      )}
      <Action.OpenInBrowser title="Open Corsair" url={hubLinks.home} icon="extension-icon.png" />
      <SignOutAction />
    </ActionPanel.Section>
  );
}
