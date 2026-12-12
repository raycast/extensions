import { useRef } from "react";
import { List, Action, ActionPanel, Color, Icon, Image, environment, openExtensionPreferences } from "@raycast/api";
import { useProfileContext } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { getProfileKey, isEnvironment } from "@src/lib/profiles";
import {
  buildNavigationTitle,
  decodeAccountScope,
  encodeAccountScope,
  environmentLabel,
  environmentsWithKeys,
  formatAccountScope,
  getCommandBaseTitle,
} from "@src/lib/account-switch";
import type { Environment, StripeProfile } from "@src/types";
import {
  ProfileSwitcherActions,
  openManageAccounts,
  useAccountSwitch,
} from "@src/components/organisms/profile-switcher";

/**
 * ListContainer - Wrapper component for Stripe data list views.
 *
 * Provides consistent UI features for all list-based Stripe views:
 * - Account · Environment dropdown (one section per account) unless the view passes its own `filter`
 * - In a pushed view (opened with `useScopedPush`, so `isPinned`), the navigation title
 *   `<title> · <Account> · Live|Test` (title: `navigationTitle` if given, else the command title). At a command's
 *   root there is no navigation title (Raycast shows the command title there): the dropdown shows the account and
 *   environment, and views that pass a `filter` show them with {@link useAccountScopeLabel} in a section subtitle.
 * - Empty state handling when API keys are missing, with the account switcher actions
 *
 * @param children - List items to display when API key is configured
 * @param listProps - Standard Raycast List component props
 *
 * @example
 * ```tsx
 * <ListContainer isLoading={isLoading} searchBarPlaceholder="Search customers...">
 *   {customers.map(customer => <List.Item ... />)}
 * </ListContainer>
 * ```
 */
/**
 * A view-specific filter. Raycast lists have one search bar accessory: when a view passes `filter`, the dropdown is
 * the filter, so the view shows account and environment itself (a section subtitle from {@link useAccountScopeLabel})
 * and they are switched with the Switch Account (⌘⇧P) and Switch Environment (⌘⇧M) actions.
 */
export type ListFilter = {
  tooltip: string;
  value: string;
  onChange: (value: string) => void;
  sections: { title?: string; items: { title: string; value: string; icon?: Image.ImageLike }[] }[];
};

export type ListContainerProps = List.Props & { filter?: ListFilter };

const ENV_ICON: Record<Environment, Image.ImageLike> = {
  live: { source: Icon.Bolt, tintColor: Color.Orange },
  test: { source: Icon.Hammer, tintColor: Color.SecondaryText },
};

/** Environments to offer for a profile: those with a key, plus the active one so the dropdown value always exists. */
const dropdownEnvironments = (profile: StripeProfile, isActive: boolean, active: Environment): Environment[] => {
  const environments = environmentsWithKeys(profile);
  if (!isActive || environments.includes(active)) return environments;
  return [...environments, active];
};

const itemTitle = (env: Environment, hasKey: boolean) =>
  hasKey ? environmentLabel(env) : `${environmentLabel(env)} (No Key)`;

const shortcutHint = (key: string) => (process.platform === "win32" ? `Ctrl+Shift+${key}` : `⌘⇧${key}`);

/**
 * Raycast calls a dropdown's `onChange` once when it first renders, sometimes with the first item instead of `value`.
 * For this dropdown the first item is the first account's Live environment, so that call would switch (and store) Live
 * every time a list opens. This returns true only for changes the user makes: the first call that arrives within
 * {@link INITIAL_CHANGE_WINDOW_MS} of mounting is the initial one and is ignored.
 */
const INITIAL_CHANGE_WINDOW_MS = 1000;

const useIsUserChange = () => {
  const mountedAt = useRef(Date.now());
  const seenFirst = useRef(false);
  return () => {
    if (seenFirst.current) return true;
    seenFirst.current = true;
    return Date.now() - mountedAt.current > INITIAL_CHANGE_WINDOW_MS;
  };
};

function AccountEnvironmentDropdown() {
  const { activeProfile, activeEnvironment, profiles, setActiveEnvironment } = useProfileContext();
  const switchTo = useAccountSwitch();
  const isUserChange = useIsUserChange();

  if (profiles.length <= 1 || !activeProfile) {
    const environments = activeProfile
      ? dropdownEnvironments(activeProfile, true, activeEnvironment)
      : ["live", "test"];
    const available = environmentsWithKeys(activeProfile);
    return (
      <List.Dropdown
        tooltip={activeProfile ? "Account and Environment" : "Environment"}
        value={activeEnvironment}
        onChange={(value) => {
          if (!isUserChange()) return;
          if (!isEnvironment(value) || value === activeEnvironment) return;
          // Through the switch hook, so a pinned (pushed) view returns to the root like every other switch.
          if (activeProfile) void switchTo(activeProfile.id, value);
          else void setActiveEnvironment(value);
        }}
      >
        {(environments as Environment[]).map((env) => (
          <List.Dropdown.Item
            key={env}
            // With no navigation title at the root, the dropdown is where the account name shows.
            title={
              activeProfile
                ? `${activeProfile.name} · ${itemTitle(env, available.includes(env))}`
                : itemTitle(env, available.includes(env))
            }
            value={env}
            icon={ENV_ICON[env]}
          />
        ))}
      </List.Dropdown>
    );
  }

  return (
    <List.Dropdown
      tooltip="Account and Environment"
      value={encodeAccountScope(activeProfile.id, activeEnvironment)}
      onChange={(value) => {
        if (!isUserChange()) return;
        const scope = decodeAccountScope(value);
        if (!scope) return;
        if (scope.profileId === activeProfile.id && scope.environment === activeEnvironment) return;
        void switchTo(scope.profileId, scope.environment);
      }}
    >
      {profiles.map((profile) => {
        const isActive = profile.id === activeProfile.id;
        const environments = dropdownEnvironments(profile, isActive, activeEnvironment);
        if (environments.length === 0) return null;
        const available = environmentsWithKeys(profile);
        return (
          <List.Dropdown.Section key={profile.id} title={profile.name}>
            {environments.map((env) => (
              <List.Dropdown.Item
                key={env}
                // The closed dropdown shows only the selected item, so it carries the account name too.
                title={`${profile.name} · ${itemTitle(env, available.includes(env))}`}
                value={encodeAccountScope(profile.id, env)}
                icon={ENV_ICON[env]}
                keywords={[profile.name, env]}
              />
            ))}
          </List.Dropdown.Section>
        );
      })}
    </List.Dropdown>
  );
}

/** `Acme GmbH · Live`: the active account and environment, for views whose search bar dropdown is a `filter`. */
export const useAccountScopeLabel = (): string => {
  const { activeProfile, activeEnvironment } = useProfileContext();
  return formatAccountScope(activeProfile?.name, activeEnvironment);
};

export function ListContainer({ children, filter, navigationTitle, ...listProps }: ListContainerProps) {
  const { activeProfile, activeEnvironment, profiles, isPinned } = useProfileContext();

  const currentApiKey = getProfileKey(activeProfile, activeEnvironment);
  const hasNoApiKey = !currentApiKey;
  const hasNoKeys = !activeProfile?.testApiKey && !activeProfile?.liveApiKey;
  const otherKeyed = environmentsWithKeys(activeProfile).filter((env) => env !== activeEnvironment);
  const profileName = activeProfile?.name || "Unknown";

  // Only pushed views get a navigation title; at the root Raycast shows the command title.
  const title = isPinned
    ? buildNavigationTitle(
        navigationTitle ?? getCommandBaseTitle(environment.entryPointName),
        activeProfile?.name,
        activeEnvironment,
      )
    : undefined;

  const switchHints = [
    otherKeyed.length > 0 && `• Switch to ${environmentLabel(otherKeyed[0])} (${shortcutHint("M")})`,
    profiles.length > 1 && `• Switch to another account (${shortcutHint("P")})`,
    `• Add a ${environmentLabel(activeEnvironment)} key to "${profileName}" in Manage Stripe Accounts`,
  ].filter(Boolean);

  return (
    <List
      {...listProps}
      navigationTitle={title}
      searchBarAccessory={
        filter ? (
          <List.Dropdown tooltip={filter.tooltip} value={filter.value} onChange={filter.onChange}>
            {filter.sections.map((section, index) => (
              <List.Dropdown.Section key={section.title ?? index} title={section.title}>
                {section.items.map((item) => (
                  <List.Dropdown.Item key={item.value} title={item.title} value={item.value} icon={item.icon} />
                ))}
              </List.Dropdown.Section>
            ))}
          </List.Dropdown>
        ) : (
          <AccountEnvironmentDropdown />
        )
      }
    >
      {hasNoApiKey ? (
        <List.EmptyView
          icon={Icon.Key}
          title={
            hasNoKeys
              ? `Connect "${profileName}" to Stripe`
              : `No ${environmentLabel(activeEnvironment)} Key for "${profileName}"`
          }
          description={
            hasNoKeys
              ? "Add a Test or Live API key to this account in Manage Stripe Accounts. A restricted key with read access is enough for viewing data."
              : `You can:\n${switchHints.join("\n")}`
          }
          actions={
            <ActionPanel>
              <Action title="Manage Stripe Accounts" icon={Icon.PersonLines} onAction={openManageAccounts} />
              {hasNoKeys && (
                <Action.OpenInBrowser
                  title="Get API Keys from Stripe"
                  url="https://dashboard.stripe.com/apikeys"
                  shortcut={SHORTCUTS.OPEN_BROWSER}
                />
              )}
              <ProfileSwitcherActions showManageAccounts={false} />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
                shortcut={SHORTCUTS.OPEN_PREFERENCES}
              />
            </ActionPanel>
          }
        />
      ) : (
        children
      )}
    </List>
  );
}
