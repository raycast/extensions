import { useCallback } from "react";
import { Action, ActionPanel, Color, Icon, LaunchType, launchCommand, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useProfileContext } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { environmentLabel, environmentsWithKeys } from "@src/lib/account-switch";
import type { Environment } from "@src/types";

/** Opens the Manage Stripe Accounts command. */
export const openManageAccounts = async () => {
  try {
    await launchCommand({ name: "manage-profiles", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to open Manage Stripe Accounts" });
  }
};

/**
 * Switches account and environment together. Both state updates are applied synchronously before either storage write
 * is awaited, so React renders the new scope once instead of briefly showing the new account in the old environment.
 *
 * Without an environment, only the account changes and the profile context picks its environment (it keeps the current
 * one when the profile has a key for it). With one, that environment is set after the account, so it wins over the
 * context's choice and is the last value written to storage.
 */
export const useAccountSwitch = () => {
  const { profiles, activeProfile, activeEnvironment, setActiveProfile, setActiveEnvironment, isPinned } =
    useProfileContext();

  return useCallback(
    async (profileId: string, environment?: Environment): Promise<void> => {
      if (!profiles.some((p) => p.id === profileId)) return;
      const profileChanges = profileId !== activeProfile?.id;
      const pending: Promise<void>[] = [];
      if (profileChanges) pending.push(setActiveProfile(profileId));
      if (environment && (profileChanges || environment !== activeEnvironment)) {
        pending.push(setActiveEnvironment(environment));
      }
      await Promise.all(pending);
      // A pushed view stays on the account it was opened from; return to the root view, which follows the switch.
      if (isPinned && pending.length > 0) await popToRoot({ clearSearchBar: false });
    },
    [profiles, activeProfile?.id, activeEnvironment, setActiveProfile, setActiveEnvironment, isPinned],
  );
};

const ENV_ICON: Record<Environment, { source: Icon; tintColor: Color }> = {
  live: { source: Icon.Bolt, tintColor: Color.Orange },
  test: { source: Icon.Hammer, tintColor: Color.SecondaryText },
};

/**
 * Account and environment actions: Switch Account (⌘⇧P) and Switch to Live/Test (⌘⇧M). Add this to the action panel
 * of every list item and empty view, so switching works even when the search bar dropdown is a view filter.
 */
export const ProfileSwitcherActions = ({ showManageAccounts = true }: { showManageAccounts?: boolean } = {}) => {
  const { activeProfile, activeEnvironment, profiles } = useProfileContext();
  const switchTo = useAccountSwitch();

  const otherEnvironment: Environment = activeEnvironment === "test" ? "live" : "test";
  const canSwitchEnvironment = environmentsWithKeys(activeProfile).includes(otherEnvironment);

  return (
    <ActionPanel.Section title="Account & Environment">
      {profiles.length > 1 && (
        <ActionPanel.Submenu title="Switch Account" icon={Icon.Person} shortcut={SHORTCUTS.SWITCH_PROFILE}>
          {profiles.map((profile) => {
            const environments = environmentsWithKeys(profile);
            const isActive = activeProfile?.id === profile.id;
            return (
              <Action
                key={profile.id}
                title={
                  environments.length
                    ? `${profile.name} (${environments.map(environmentLabel).join(", ")})`
                    : `${profile.name} (No Keys)`
                }
                icon={
                  isActive
                    ? { source: Icon.Checkmark, tintColor: Color.Green }
                    : { source: Icon.Circle, tintColor: profile.color ?? Color.SecondaryText }
                }
                onAction={() => switchTo(profile.id)}
              />
            );
          })}
        </ActionPanel.Submenu>
      )}
      {canSwitchEnvironment && (
        <Action
          title={`Switch to ${environmentLabel(otherEnvironment)}`}
          icon={ENV_ICON[otherEnvironment]}
          shortcut={SHORTCUTS.SWITCH_ENVIRONMENT}
          onAction={() => switchTo(activeProfile?.id ?? "", otherEnvironment)}
        />
      )}
      {showManageAccounts && (
        <Action title="Manage Stripe Accounts" icon={Icon.PersonLines} onAction={openManageAccounts} />
      )}
    </ActionPanel.Section>
  );
};
