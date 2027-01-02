import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { ErrorView, PlannerAction } from "./components/common";
import { ConnectionList } from "./components/connection-list";
import { StationPicker } from "./components/station-list";
import { describeError } from "./lib/errors";
import { formatDay, formatTime } from "./lib/format";
import { splitStations, useFavorites, useStations } from "./lib/hooks";

export default function Command() {
  const { data, error, isLoading, reload } = useStations();
  const favorites = useFavorites();
  // undefined: not touched yet (From then defaults to the home station). null: explicitly empty.
  const [fromChoice, setFrom] = useState<string | null>();
  const [toId, setTo] = useState<string | null>(null);

  if (!data || !favorites.routes) {
    return (
      <List isLoading={isLoading || !favorites.routes}>
        {error ? <ErrorView error={error} onRetry={reload} /> : <List.EmptyView title="Loading Stations…" />}
      </List>
    );
  }

  const split = splitStations(data.stations, favorites.routes);
  const fromId = fromChoice === undefined ? (split.home?.id ?? null) : fromChoice;
  const from = data.stations.find((s) => s.id === fromId);
  const to = data.stations.find((s) => s.id === toId);
  const route =
    from && to && from.id !== to.id
      ? { from: { id: from.id, name: from.name }, to: { id: to.id, name: to.name } }
      : undefined;

  const incomplete = () => showToast({ style: Toast.Style.Failure, title: "Choose Two Different Stations" });

  const showConnections = route ? (
    <Action.Push title="Show Connections" icon={Icon.Train} target={<ConnectionList route={route} />} />
  ) : (
    <Action title="Show Connections" icon={Icon.Train} onAction={incomplete} />
  );

  const choose = (field: "From" | "To", onSelect: (id: string) => void) => (
    <Action.Push
      title={`Choose ${field} Station`}
      icon={Icon.MagnifyingGlass}
      target={
        <StationPicker
          title={`${field} Station`}
          favorites={split.favorites}
          others={split.others}
          home={split.home}
          onSelect={onSelect}
        />
      }
    />
  );

  const shared = (
    <>
      <Action
        title="Swap Direction"
        icon={Icon.Switch}
        shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
        onAction={() => {
          setFrom(toId);
          setTo(fromId);
        }}
      />
      <Action
        title="Save to Favorite Routes"
        icon={Icon.Star}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
        onAction={() => (route ? favorites.add(route) : incomplete())}
      />
      <Action title="Reload Station List" icon={Icon.ArrowClockwise} onAction={reload} />
      <PlannerAction />
    </>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Press Return to choose a station">
      <List.Section title="Route">
        <List.Item
          id="from"
          icon={Icon.Pin}
          title="From"
          subtitle={from?.name ?? "Choose a station"}
          actions={
            <ActionPanel>
              {choose("From", setFrom)}
              {showConnections}
              {shared}
            </ActionPanel>
          }
        />
        <List.Item
          id="to"
          icon={Icon.Pin}
          title="To"
          subtitle={to?.name ?? "Choose a station"}
          actions={
            <ActionPanel>
              {choose("To", setTo)}
              {showConnections}
              {shared}
            </ActionPanel>
          }
        />
        <List.Item
          id="show"
          icon={Icon.Train}
          title="Show Connections"
          subtitle={route ? `${route.from.name} → ${route.to.name}` : "Choose two different stations first"}
          actions={
            <ActionPanel>
              {showConnections}
              {shared}
            </ActionPanel>
          }
        />
      </List.Section>
      {(data.stale || split.homeWarning) && (
        <List.Section title="Notices">
          {data.stale && (
            <List.Item
              icon={Icon.WifiDisabled}
              title="Offline Station List"
              subtitle={`Saved ${formatDay(data.fetchedAt / 1000)} ${formatTime(data.fetchedAt / 1000)}. ${describeError(data.error).title}.`}
              actions={<ActionPanel>{shared}</ActionPanel>}
            />
          )}
          {split.homeWarning && (
            <List.Item
              icon={Icon.Warning}
              title="Home Station"
              subtitle={split.homeWarning}
              actions={<ActionPanel>{shared}</ActionPanel>}
            />
          )}
        </List.Section>
      )}
    </List>
  );
}
