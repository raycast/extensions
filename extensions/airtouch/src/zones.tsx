import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { RefreshErrorItem, StateErrorView } from "./components/feedback";
import { ZoneItem } from "./components/items";
import { useAirTouchState } from "./lib/state";

export default function Command() {
  const { data, isLoading, error, revalidate } = useAirTouchState();

  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }

  const zones = data?.zones ?? [];
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Control Zones"
      searchBarPlaceholder="Search zones"
    >
      {error ? (
        <List.Section title="Connection">
          <RefreshErrorItem error={error} onRetry={revalidate} />
        </List.Section>
      ) : null}
      {zones.map((zone) => (
        <ZoneItem key={zone.id} zone={zone} revalidate={revalidate} />
      ))}
      {!isLoading && data !== undefined && zones.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="No zones reported"
          description="The console did not report any zones."
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
