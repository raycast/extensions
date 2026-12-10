import { Action, ActionPanel, Color, Icon } from "@raycast/api";
import { useProfileContext } from "@src/hooks";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { getEnvironmentLabel } from "@src/utils/environment-helpers";

const CHECKED_ICON = { source: Icon.CheckCircle, tintColor: Color.Green };

/**
 * Profile and Environment switcher action panel section
 * Add this to any ActionPanel to allow users to switch profiles and environments
 */
export const ProfileSwitcherActions = () => {
  const { activeProfile, activeEnvironment, profiles, setActiveProfile, setActiveEnvironment } = useProfileContext();

  return (
    <ActionPanel.Section title="Account & Environment">
      {profiles.length > 1 && (
        <ActionPanel.Submenu title="Switch Account" icon={Icon.Person} shortcut={SHORTCUTS.SWITCH_PROFILE}>
          {profiles.map((profile) => (
            <Action
              key={profile.id}
              title={profile.name}
              icon={
                activeProfile?.id === profile.id
                  ? CHECKED_ICON
                  : { source: Icon.Circle, tintColor: profile.color ?? Color.SecondaryText }
              }
              onAction={() => setActiveProfile(profile.id)}
            />
          ))}
        </ActionPanel.Submenu>
      )}

      <ActionPanel.Submenu
        title={`Environment: ${getEnvironmentLabel(activeEnvironment)}`}
        icon={Icon.Globe}
        shortcut={SHORTCUTS.SWITCH_ENVIRONMENT}
      >
        <Action
          title="Test Mode"
          icon={activeEnvironment === "test" ? CHECKED_ICON : Icon.Circle}
          onAction={() => setActiveEnvironment("test")}
        />
        <Action
          title="Live Mode"
          icon={activeEnvironment === "live" ? CHECKED_ICON : Icon.Circle}
          onAction={() => setActiveEnvironment("live")}
        />
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );
};
