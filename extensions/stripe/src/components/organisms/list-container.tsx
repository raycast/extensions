import { List, Action, ActionPanel, Icon, Image, openExtensionPreferences } from "@raycast/api";
import { useProfileContext } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { getEnvironmentLabel, getOppositeEnvironment } from "@src/utils/environment-helpers";
import { isEnvironment } from "@src/lib/profiles";

/**
 * ListContainer - Wrapper component for Stripe data list views.
 *
 * Provides consistent UI features for all list-based Stripe views:
 * - Environment switcher dropdown (Test/Live mode)
 * - Empty state handling when API keys are missing
 * - Profile-aware error messages and setup guidance
 * - Quick actions to configure API keys or switch environments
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
 * the filter, and account and environment are shown in the navigation title and switched with the
 * Switch Account (⌘⇧P) and Switch Environment (⌘⇧M) actions.
 */
export type ListFilter = {
  tooltip: string;
  value: string;
  onChange: (value: string) => void;
  sections: { title?: string; items: { title: string; value: string; icon?: Image.ImageLike }[] }[];
};

export type ListContainerProps = List.Props & { filter?: ListFilter };

export function ListContainer({ children, filter, ...listProps }: ListContainerProps) {
  const { activeProfile, activeEnvironment, setActiveEnvironment } = useProfileContext();

  // Check if current profile has the required API key for the selected environment
  const currentApiKey = activeEnvironment === "test" ? activeProfile?.testApiKey : activeProfile?.liveApiKey;
  const hasNoApiKey = !currentApiKey;

  // Check if profile has ANY keys at all
  const hasNoKeys = !activeProfile?.testApiKey && !activeProfile?.liveApiKey;

  // Environment labels
  const oppositeEnv = getOppositeEnvironment(activeEnvironment);
  const envLabel = getEnvironmentLabel(activeEnvironment);
  const oppositeEnvLabel = getEnvironmentLabel(oppositeEnv);

  return (
    <List
      {...listProps}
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
          <List.Dropdown
            tooltip="Select Environment"
            value={activeEnvironment}
            onChange={(newValue) => {
              if (isEnvironment(newValue) && newValue !== activeEnvironment) {
                void setActiveEnvironment(newValue);
              }
            }}
          >
            <List.Dropdown.Item title="Test Mode" value="test" />
            <List.Dropdown.Item title="Live Mode" value="live" />
          </List.Dropdown>
        )
      }
    >
      {hasNoApiKey ? (
        <List.EmptyView
          title={hasNoKeys ? "Welcome to Stripe!" : `No ${envLabel} API Key`}
          description={
            hasNoKeys
              ? `Connect your Stripe account to get started.\n\nYou'll be able to:\n• View charges, customers, and events\n• Check account balance\n• Manage subscriptions\n• Create payment links\n• And more!\n\nProfile: "${activeProfile?.name || "Unknown"}"`
              : `The current profile doesn't have a ${activeEnvironment} API key.\n\nYou can either:\n• Switch to ${oppositeEnvLabel} Mode (if you have that key)\n• Add the ${activeEnvironment} key to this profile\n• Switch to a different profile in Manage Profiles\n\nProfile: "${activeProfile?.name || "Unknown"}"`
          }
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
                shortcut={SHORTCUTS.OPEN_PREFERENCES}
              />
              {hasNoKeys ? (
                <Action.OpenInBrowser
                  title="Get Api Keys from Stripe"
                  url="https://dashboard.stripe.com/apikeys"
                  shortcut={SHORTCUTS.OPEN_BROWSER}
                />
              ) : (
                <Action
                  title={`Switch to ${oppositeEnvLabel} Mode`}
                  icon={Icon.Switch}
                  onAction={() => setActiveEnvironment(oppositeEnv)}
                  shortcut={SHORTCUTS.SWITCH_ENVIRONMENT}
                />
              )}
            </ActionPanel>
          }
        />
      ) : (
        children
      )}
    </List>
  );
}
