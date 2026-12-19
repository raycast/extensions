import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { canceledAt, expectedTime, isCanceled } from "../lib/journey";
import {
  formatDay,
  formatDelay,
  formatDuration,
  formatTime,
  formatTransfers,
  isSameDay,
  tripSummary,
} from "../lib/format";
import { reverseRoute, routeKey } from "../lib/favorites";
import { useFavorites, useRequest } from "../lib/hooks";
import { api, language } from "../lib/raycast";
import type { Connection, FavoriteRoute } from "../lib/types";
import { ErrorView, PlannerAction } from "./common";
import { JourneyDetail } from "./journey-detail";

function accessories(connection: Connection): List.Item.Accessory[] {
  const { departure, arrival } = connection;
  const result: List.Item.Accessory[] = [];
  const canceled = canceledAt(connection);
  if (canceled.length > 0) {
    result.push({ tag: { value: "Canceled", color: Color.Red }, tooltip: `Canceled at ${canceled.join(", ")}` });
  }
  const departureDelay = formatDelay(departure.delay);
  if (departureDelay) {
    result.push({
      tag: { value: `Dep ${departureDelay}`, color: Color.Red },
      tooltip: `Expected departure ${formatTime(expectedTime(departure))}`,
    });
  }
  const arrivalDelay = formatDelay(arrival.delay);
  if (arrivalDelay) {
    result.push({
      tag: { value: `Arr ${arrivalDelay}`, color: Color.Red },
      tooltip: `Expected arrival ${formatTime(expectedTime(arrival))}`,
    });
  }
  const changed = connection.legs.flatMap((leg) => [leg.from, leg.to]).filter((e) => e.platformChanged);
  if (changed.length > 0) {
    result.push({
      tag: { value: "Platform changed", color: Color.Orange },
      tooltip: changed.map((e) => `${e.station}: platform ${e.platform}`).join(", "),
    });
  }
  result.push({ text: `Pl. ${departure.platform} → ${arrival.platform}`, tooltip: "Departure and arrival platform" });
  if (!isSameDay(expectedTime(departure), Date.now() / 1000)) {
    result.push({ tag: formatDay(expectedTime(departure)) });
  }
  return result;
}

export function ConnectionList({ route: initialRoute }: { route: FavoriteRoute }) {
  const [route, setRoute] = useState(initialRoute);
  const favorites = useFavorites();
  const same = route.from.id === route.to.id;
  const { data, error, isLoading, reload } = useRequest(`${routeKey(route)}-${language()}`, () =>
    same ? Promise.resolve([]) : api.connections(route.from.id, route.to.id, language()),
  );
  const saved = favorites.routes?.some((r) => routeKey(r) === routeKey(route));

  const routeActions = (
    <>
      <Action
        title="Swap Direction"
        icon={Icon.Switch}
        shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
        onAction={() => setRoute(reverseRoute(route))}
      />
      {saved ? (
        <Action title="Remove from Favorite Routes" icon={Icon.StarDisabled} onAction={() => favorites.remove(route)} />
      ) : (
        <Action
          title="Save to Favorite Routes"
          icon={Icon.Star}
          shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
          onAction={() => favorites.add(route)}
        />
      )}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={reload}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${route.from.name} → ${route.to.name}`}
      searchBarPlaceholder="Filter connections"
      actions={
        <ActionPanel>
          {routeActions}
          <PlannerAction />
        </ActionPanel>
      }
    >
      {error && !data ? (
        <ErrorView error={error} onRetry={reload} />
      ) : data?.length ? (
        <List.Section title={`${route.from.name} → ${route.to.name}`} subtitle={error ? "Not up to date" : undefined}>
          {data.map((connection) => (
            <List.Item
              key={connection.id}
              icon={
                isCanceled(connection)
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.Train, tintColor: Color.PrimaryText }
              }
              title={`${formatTime(connection.departure.time)} → ${formatTime(connection.arrival.time)}`}
              subtitle={`${formatDuration(connection.duration)} · ${formatTransfers(connection)}`}
              accessories={accessories(connection)}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Journey Details"
                    icon={Icon.List}
                    target={<JourneyDetail connection={connection} />}
                  />
                  <Action.CopyToClipboard title="Copy Trip Summary" content={tripSummary(connection)} />
                  <PlannerAction />
                  {routeActions}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={same ? "Choose Two Different Stations" : "No Journey Found"}
            description={same ? undefined : "iRail found no connection between these stations."}
            actions={
              <ActionPanel>
                {routeActions}
                <PlannerAction />
              </ActionPanel>
            }
          />
        )
      )}
    </List>
  );
}
