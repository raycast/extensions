import { Action, ActionPanel, Icon, openCommandPreferences, openExtensionPreferences, Widget } from "@raycast/api";
import { useMemo } from "react";
import { CountStatus } from "../counts";
import { providers } from "../platforms";
import { getCountDisplay } from "./count-display";
import { useFeaturedProfile } from "./use-featured-profile";
import { useWidgetCounts } from "./use-widget-counts";
import { needsYouTubeKey, profileActions } from "./widget-actions";
import { useSettingsForWidgetRun } from "./widget-settings";

export default function SelectedSocialMedia() {
  const { preferences, profiles, credentials } = useSettingsForWidgetRun<Preferences.Widgets.SelectedSocialMedia>();
  const preferred = preferences.selectedPlatform;
  const requested = preferred && preferred !== "none" && Object.hasOwn(providers, preferred) ? preferred : undefined;
  const featured = useFeaturedProfile(profiles, requested);
  const { selected } = featured;
  const accounts = useMemo(() => (selected ? [selected] : []), [selected]);
  const { readings, isLoading, refresh } = useWidgetCounts(accounts, credentials);
  const provider = featured.platform && providers[featured.platform];
  const reading = selected && readings.get(selected.key);
  const display = provider && getCountDisplay(provider.name, reading);

  return (
    <Widget.Stats
      isLoading={isLoading || featured.isLoading}
      actions={
        <ActionPanel>
          {selected ? (
            profileActions(selected, needsYouTubeKey(accounts, credentials), refresh)
          ) : (
            <Action title="Add Accounts" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {featured.choices.length > 1 && (
            <ActionPanel.Submenu title="Choose Account" icon={Icon.Person}>
              {featured.choices.map((account) => (
                <Action
                  key={account.key}
                  title={account.label}
                  icon={account.key === selected?.key ? Icon.Checkmark : Icon.Person}
                  onAction={() => featured.choose(account)}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action title="Change Featured Platform" icon={Icon.List} onAction={openCommandPreferences} />
          {selected && <Action title="Manage Accounts" icon={Icon.Gear} onAction={openExtensionPreferences} />}
        </ActionPanel>
      }
    >
      {selected ? (
        <Widget.EmptyState
          title="Count Unavailable"
          subtitle={reading?.status === CountStatus.Unavailable ? reading.error : undefined}
        />
      ) : (
        <Widget.EmptyState
          title={provider ? `No ${provider.name} Account` : "Add an Account"}
          subtitle="Add a handle or profile link in extension settings."
        />
      )}
      {selected && provider && display && (
        <Widget.Stats.Item id={selected.key} title={`${provider.name} · ${selected.label}`} {...display} />
      )}
    </Widget.Stats>
  );
}
