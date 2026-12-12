import { Action, ActionPanel, Color, Icon, List, PopToRootType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useProfileContext } from "@src/hooks";
import { openManageAccounts, useAccountSwitch, withProfileContext } from "@src/components";
import {
  environmentLabel,
  formatAccountScope,
  listAccountScopes,
  type AccountScopeEntry,
} from "@src/lib/account-switch";

const ENV_TAG_COLOR = { live: Color.Orange, test: Color.SecondaryText } as const;

/**
 * Switch Stripe Account: every account × environment with a key. Enter makes it the active scope for all commands
 * (profile and environment are global), confirms with a HUD and closes Raycast. The active scope is marked with a
 * checkmark and an Active tag.
 */
const SwitchAccount = () => {
  const { profiles, activeProfile, activeEnvironment } = useProfileContext();
  const switchTo = useAccountSwitch();
  const entries = listAccountScopes(profiles, activeProfile?.id, activeEnvironment);

  const select = async (entry: AccountScopeEntry) => {
    try {
      // Awaited so the choice is stored before Raycast closes the command. On failure switchTo has already shown a
      // failure toast; keep the list open so the user can retry.
      const saved = await switchTo(entry.profile.id, entry.environment);
      if (!saved) return;
      await showHUD(`Switched to ${formatAccountScope(entry.profile.name, entry.environment)}`, {
        clearRootSearch: true,
        popToRootType: PopToRootType.Immediate,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to switch account" });
    }
  };

  return (
    <List searchBarPlaceholder="Search accounts">
      <List.EmptyView
        icon={Icon.PersonLines}
        title="No Accounts with API Keys"
        description="Add a Test or Live API key to an account in Manage Stripe Accounts."
        actions={
          <ActionPanel>
            <Action title="Manage Stripe Accounts" icon={Icon.PersonLines} onAction={openManageAccounts} />
          </ActionPanel>
        }
      />
      {entries.map((entry) => (
        <List.Item
          key={entry.value}
          id={entry.value}
          title={entry.profile.name}
          subtitle={entry.subtitle}
          keywords={entry.keywords}
          icon={
            entry.isActive
              ? { source: Icon.Checkmark, tintColor: Color.Green }
              : { source: Icon.Circle, tintColor: entry.profile.color ?? Color.SecondaryText }
          }
          accessories={[
            ...(entry.isActive ? [{ tag: { value: "Active", color: Color.Green }, tooltip: "Current account" }] : []),
            {
              tag: { value: environmentLabel(entry.environment), color: ENV_TAG_COLOR[entry.environment] },
              tooltip: entry.environment === "live" ? "Live mode: real money" : "Test mode",
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title={entry.isActive ? "Keep This Account" : "Switch Account"}
                icon={Icon.Switch}
                onAction={() => select(entry)}
              />
              <Action title="Manage Stripe Accounts" icon={Icon.PersonLines} onAction={openManageAccounts} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
};

export default withProfileContext(SwitchAccount);
