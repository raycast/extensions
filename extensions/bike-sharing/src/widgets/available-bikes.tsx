import { ActionPanel, getPreferenceValues, Widget } from "@raycast/api";
import { MapActions } from "../components/station-actions";
import { emptyState, staleText, useFavoriteStations, WidgetActions } from "../components/widget-shared";
import { countColor, countSummary, ringFraction } from "../station-ui";

/** One ring for each station: the number is the available bikes, the ring is the part of the docks that has a bike. */
export default function AvailableBikes() {
  const { group } = getPreferenceValues<Preferences.Widgets.AvailableBikes>();
  const { state, isLoading, reload } = useFavoriteStations(group);
  const stale = staleText(state);

  return (
    <Widget.Gauges isLoading={isLoading} actions={<WidgetActions onReload={reload} />}>
      <Widget.EmptyState {...emptyState(state)} />
      {state?.kind === "ready"
        ? state.stations.map((station) => (
            <Widget.Gauges.Item
              key={station.id}
              id={station.id}
              title={station.name}
              value={station.online ? String(station.total) : "Offline"}
              fraction={station.online ? ringFraction(station) : undefined}
              color={station.online ? countColor(station.total) : undefined}
              isStale={stale !== undefined}
              tooltip={[station.online ? countSummary(station, state) : "Station is offline", stale]
                .filter(Boolean)
                .join(" · ")}
              actions={
                <ActionPanel>
                  <MapActions station={station} />
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.Gauges>
  );
}
