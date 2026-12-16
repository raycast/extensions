import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { expectedTime } from "../lib/journey";
import { formatDelay, formatDuration, formatPlatform, formatTime, tripSummary } from "../lib/format";
import type { Connection, StopEvent } from "../lib/types";
import { PlannerAction } from "./common";

function eventAccessories(event: StopEvent): List.Item.Accessory[] {
  const delay = formatDelay(event.delay);
  return [
    ...(event.canceled ? [{ tag: { value: "Canceled", color: Color.Red } }] : []),
    ...(delay
      ? [{ tag: { value: delay, color: Color.Red }, tooltip: `Expected ${formatTime(expectedTime(event))}` }]
      : []),
    ...(event.walking
      ? []
      : event.platformChanged
        ? [{ tag: { value: formatPlatform(event.platform, true), color: Color.Orange } }]
        : [{ text: formatPlatform(event.platform, false) }]),
  ];
}

export function JourneyDetail({ connection }: { connection: Connection }) {
  const actions = (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Trip Summary" content={tripSummary(connection)} />
      <PlannerAction />
    </ActionPanel>
  );

  return (
    <List navigationTitle="Journey Details" searchBarPlaceholder="Filter stations">
      {connection.legs.map((leg, index) => {
        const wait = connection.transfers[index - 1];
        const title = leg.walking
          ? "Walk"
          : [leg.from.vehicle, leg.from.direction && `direction ${leg.from.direction}`].filter(Boolean).join(", ");
        return (
          <List.Section key={index} title={title}>
            {wait && (
              <List.Item
                icon={{ source: Icon.Switch, tintColor: wait.seconds <= 0 ? Color.Red : Color.SecondaryText }}
                title={`Change at ${wait.station}`}
                subtitle={wait.seconds <= 0 ? "Connection at risk" : `${formatDuration(wait.seconds)} to change`}
                actions={actions}
              />
            )}
            <List.Item
              icon={leg.walking ? Icon.Footprints : Icon.ArrowRightCircle}
              title={leg.from.station}
              subtitle={`Departs ${formatTime(leg.from.time)}`}
              keywords={["departs"]}
              accessories={eventAccessories(leg.from)}
              actions={actions}
            />
            <List.Item
              icon={Icon.Pin}
              title={leg.to.station}
              subtitle={`Arrives ${formatTime(leg.to.time)}`}
              keywords={["arrives"]}
              accessories={eventAccessories(leg.to)}
              actions={actions}
            />
          </List.Section>
        );
      })}
      {connection.alerts.length > 0 && (
        <List.Section title="Travel Alerts">
          {[...new Set(connection.alerts)].map((alert) => (
            <List.Item key={alert} icon={Icon.Info} title={alert} actions={actions} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
