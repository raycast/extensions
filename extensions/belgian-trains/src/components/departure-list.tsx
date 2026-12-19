import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { expectedTime } from "../lib/journey";
import { formatDelay, formatPlatform, formatTime } from "../lib/format";
import { useRequest } from "../lib/hooks";
import { api, language } from "../lib/raycast";
import type { Departure, StationRef } from "../lib/types";
import { ErrorView, PlannerAction } from "./common";

function accessories(departure: Departure): List.Item.Accessory[] {
  const delay = formatDelay(departure.delay);
  return [
    ...(departure.canceled ? [{ tag: { value: "Canceled", color: Color.Red } }] : []),
    ...(delay
      ? [{ tag: { value: delay, color: Color.Red }, tooltip: `Expected ${formatTime(expectedTime(departure))}` }]
      : []),
    ...(departure.left ? [{ tag: "Departed" }] : []),
    { text: departure.vehicle },
    departure.platformChanged
      ? { tag: { value: formatPlatform(departure.platform, true), color: Color.Orange } }
      : { text: formatPlatform(departure.platform, false) },
  ];
}

export function DepartureList({ station }: { station: StationRef }) {
  const { data, error, isLoading, reload } = useRequest(`${station.id}-${language()}`, () =>
    api.liveboard(station.id, language()),
  );

  const actions = (
    <ActionPanel>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={reload}
      />
      <PlannerAction />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={station.name}
      searchBarPlaceholder="Filter by destination or train"
      actions={actions}
    >
      {error && !data ? (
        <ErrorView error={error} onRetry={reload} />
      ) : data?.length ? (
        <List.Section title={`Departures from ${station.name}`} subtitle={error ? "Not up to date" : undefined}>
          {data.map((departure) => (
            <List.Item
              key={departure.id}
              icon={
                departure.canceled
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.Train, tintColor: Color.PrimaryText }
              }
              title={formatTime(departure.time)}
              subtitle={departure.destination}
              keywords={[departure.destination, departure.vehicle]}
              accessories={accessories(departure)}
              actions={actions}
            />
          ))}
        </List.Section>
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.Moon}
            title="No Upcoming Departures"
            description="iRail lists no departures from this station right now."
            actions={actions}
          />
        )
      )}
    </List>
  );
}
