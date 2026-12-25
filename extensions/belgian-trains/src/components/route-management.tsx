import { Action, ActionPanel, Alert, confirmAlert, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { routeKey } from "../lib/favorites";
import { splitStations, useFavorites, useStations } from "../lib/hooks";
import type { FavoriteRoute, StationRef } from "../lib/types";
import { ErrorView } from "./common";
import { StationPicker } from "./station-list";

export async function confirmRemove(route: FavoriteRoute, remove: (route: FavoriteRoute) => Promise<void>) {
  const confirmed = await confirmAlert({
    title: "Remove Favorite Route?",
    message: `${route.from.name} → ${route.to.name}`,
    primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
  });
  if (confirmed) await remove(route);
}

/** Saved names are shown offline; current-language names replace them when the list is available. */
export function useStationNames() {
  const stations = useStations();
  const named = (station: StationRef): StationRef => ({
    id: station.id,
    name: stations.data?.stations.find((s) => s.id === station.id)?.name ?? station.name,
  });
  return { stations, named };
}

/** Choose two stations and save them, without looking up any trains. */
export function AddRoute() {
  const { data, error, isLoading, reload } = useStations();
  const favorites = useFavorites();
  const { pop } = useNavigation();
  // undefined: not touched yet (From then defaults to the home station).
  const [fromChoice, setFrom] = useState<string>();
  const [toId, setTo] = useState<string>();

  if (!data || !favorites.routes) {
    return (
      <List navigationTitle="Add Route" isLoading={isLoading || !favorites.routes}>
        {error ? <ErrorView error={error} onRetry={reload} /> : <List.EmptyView title="Loading Stations…" />}
      </List>
    );
  }

  const split = splitStations(data.stations, favorites.routes);
  const from = data.stations.find((s) => s.id === (fromChoice ?? split.home?.id));
  const to = data.stations.find((s) => s.id === toId);

  async function save() {
    if (!from || !to || from.id === to.id) {
      await showToast({ style: Toast.Style.Failure, title: "Choose Two Different Stations" });
      return;
    }
    const route = { from: { id: from.id, name: from.name }, to: { id: to.id, name: to.name } };
    if (await favorites.add(route)) pop();
  }

  const saveAction = <Action title="Save Favorite" icon={Icon.Star} onAction={save} />;

  const row = (field: "From" | "To", value: string | undefined, onSelect: (id: string) => void) => (
    <List.Item
      id={field.toLowerCase()}
      icon={Icon.Pin}
      title={field}
      subtitle={value ?? "Choose a station"}
      actions={
        <ActionPanel>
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
          {saveAction}
        </ActionPanel>
      }
    />
  );

  return (
    <List navigationTitle="Add Route" searchBarPlaceholder="Press Return to choose a station">
      {row("From", from?.name, setFrom)}
      {row("To", to?.name, setTo)}
      <List.Item
        id="save"
        icon={Icon.Star}
        title="Save Favorite"
        subtitle={from && to ? `${from.name} → ${to.name}` : "Choose two stations first"}
        actions={<ActionPanel>{saveAction}</ActionPanel>}
      />
    </List>
  );
}

/** Every saved route with removal as the main action. */
export function ManageRoutes() {
  const favorites = useFavorites();
  const { named } = useStationNames();

  return (
    <List
      navigationTitle="Manage Routes"
      isLoading={!favorites.routes}
      searchBarPlaceholder="Press Return to remove a route"
    >
      <List.EmptyView icon={Icon.Star} title="No Favorite Routes" />
      {favorites.routes?.map((route) => {
        const shown = { from: named(route.from), to: named(route.to) };
        return (
          <List.Item
            key={routeKey(route)}
            icon={Icon.Trash}
            title={`${shown.from.name} → ${shown.to.name}`}
            keywords={[route.from.name, route.to.name]}
            actions={
              <ActionPanel>
                <Action
                  title="Remove Route"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => confirmRemove(shown, favorites.remove)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
