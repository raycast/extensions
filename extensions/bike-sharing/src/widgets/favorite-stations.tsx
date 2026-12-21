import { ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { MapActions } from "../components/station-actions";
import { emptyState, staleText, useFavoriteStations, WidgetActions } from "../components/widget-shared";
import { stationAccessories } from "../station-ui";

export default function FavoriteStations() {
  const { group } = getPreferenceValues<Preferences.Widgets.FavoriteStations>();
  const { state, isLoading, reload } = useFavoriteStations(group);
  const stale = staleText(state);

  return (
    <Widget.List isLoading={isLoading} layout="rows" actions={<WidgetActions onReload={reload} />}>
      <Widget.EmptyState {...emptyState(state)} />
      {state?.kind === "ready"
        ? state.stations.map((station) => (
            <Widget.List.Item
              key={station.id}
              id={station.id}
              title={station.name}
              subtitle={stale ? { value: stale, color: Color.SecondaryText } : undefined}
              icon={{ source: Icon.Bike, tintColor: station.online ? Color.Green : Color.Red }}
              accessories={stationAccessories(station, station.online, state)}
              actions={
                <ActionPanel>
                  <MapActions station={station} />
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.List>
  );
}
