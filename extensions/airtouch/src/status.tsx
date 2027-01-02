import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { AcItem, ZoneItem } from "./components/items";
import { RefreshErrorItem, StateErrorView } from "./components/feedback";
import { formatDriverName } from "./lib/format";
import { useAirTouchState } from "./lib/state";

export default function Command() {
  const { data, isLoading, error, revalidate } = useAirTouchState();

  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }

  const acs = data?.acs ?? [];
  const zones = data?.zones ?? [];
  const isEmpty =
    !isLoading && data !== undefined && acs.length === 0 && zones.length === 0;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search AC units and zones"
      filtering={true}
    >
      {error ? (
        <List.Section title="Connection">
          <RefreshErrorItem error={error} onRetry={revalidate} />
        </List.Section>
      ) : null}
      {acs.length > 0 ? (
        <List.Section
          title={
            data?.driverName
              ? `Air Conditioner · ${formatDriverName(data.driver, data.driverName)}`
              : "Air Conditioner"
          }
        >
          {acs.map((ac) => (
            <AcItem key={ac.id} ac={ac} revalidate={revalidate} />
          ))}
        </List.Section>
      ) : null}
      {zones.length > 0 ? (
        <List.Section
          title={`Zones (${zones.filter((zone) => zone.on).length}/${zones.length} on)`}
        >
          {zones.map((zone) => (
            <ZoneItem key={zone.id} zone={zone} revalidate={revalidate} />
          ))}
        </List.Section>
      ) : null}
      {isEmpty ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="No AirTouch devices reported"
          description="The console answered but did not report any AC units or zones."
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
