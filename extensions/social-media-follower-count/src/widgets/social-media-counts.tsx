import { Action, ActionPanel, Icon, openCommandPreferences, openExtensionPreferences, Widget } from "@raycast/api";
import { useMemo } from "react";
import { isAccount } from "../accounts";
import { CountStatus } from "../counts";
import { providers } from "../platforms";
import { getCountDisplay } from "./count-display";
import { sortEntries } from "./overview-sort";
import { useWidgetCounts } from "./use-widget-counts";
import { needsYouTubeKey, profileActions } from "./widget-actions";
import { useSettingsForWidgetRun } from "./widget-settings";

const overviewLimit = 12;

export default function SocialMediaCounts() {
  const { preferences, profiles, credentials } = useSettingsForWidgetRun<Preferences.Widgets.SocialMediaCounts>();
  const { entries, accounts } = useMemo(() => {
    const entries = profiles.slice(0, overviewLimit);
    return { entries, accounts: entries.filter(isAccount) };
  }, [profiles]);
  const { readings, isLoading, refresh } = useWidgetCounts(accounts, credentials);
  const rows = sortEntries(entries, readings, preferences.sortOrder);
  const firstAccount = rows.find(isAccount);
  const showYouTubeSetup = needsYouTubeKey(accounts, credentials);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {firstAccount ? (
            profileActions(firstAccount, showYouTubeSetup, refresh, "Open First Profile")
          ) : (
            <Action title="Add Accounts" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          <Action title="Sort Accounts" icon={Icon.List} onAction={openCommandPreferences} />
          {firstAccount && <Action title="Manage Accounts" icon={Icon.Gear} onAction={openExtensionPreferences} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Add Accounts" subtitle="Add handles or profile links in extension settings." />
      {rows.map((row) => {
        if (!isAccount(row)) {
          return (
            <Widget.List.Item
              key={row.key}
              id={row.key}
              title={row.input}
              icon={Icon.Warning}
              accessories={[{ text: "Check Account", tooltip: row.error }]}
              actions={
                <ActionPanel>
                  <Action title="Fix Account" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel>
              }
            />
          );
        }

        const provider = providers[row.platform];
        const reading = readings.get(row.key);
        const display = getCountDisplay(provider.metric, reading);
        return (
          <Widget.List.Item
            key={row.key}
            id={row.key}
            icon={{ value: `${row.platform}.png`, tooltip: provider.name }}
            title={row.label}
            accessories={[
              {
                text: display?.value ?? "Unavailable",
                icon: display?.isStale ? Icon.Clock : undefined,
                tooltip: reading?.status === CountStatus.Unavailable ? reading.error : display?.tooltip,
              },
            ]}
            actions={
              <ActionPanel>
                {profileActions(row, showYouTubeSetup && row.platform === "youtube", refresh)}
                <Action title="Manage Accounts" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
