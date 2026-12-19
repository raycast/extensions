import { Action, ActionPanel, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import type { ReactElement } from "react";

import { signOut } from "../lib/auth";
import type { CommandName } from "../lib/config";
import { showFailure } from "../lib/errors";
import type { ViewSession } from "../lib/session";
import { OrganizationForm } from "./organization-form";

export function SignOutAction(): ReactElement {
  return (
    <Action
      title="Sign out"
      icon={Icon.Logout}
      style={Action.Style.Destructive}
      onAction={async () => {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Signing out" });
        try {
          await signOut();
          await popToRoot({ clearSearchBar: true });
          await showHUD("Signed out of Shipmail");
        } catch (error) {
          toast.hide();
          await showFailure("Signed out on this Mac only", error);
        }
      }}
    />
  );
}

export function AccountActions(props: { readonly command: CommandName; readonly session: ViewSession }): ReactElement {
  return (
    <ActionPanel.Section title="Account">
      <Action.Push
        title="Change Organization"
        icon={Icon.Building}
        target={<OrganizationForm command={props.command} onSelected={props.session.reopen} pushed />}
      />
      <SignOutAction />
    </ActionPanel.Section>
  );
}
