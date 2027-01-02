import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { ErrorView } from "./components/common";
import { DepartureList } from "./components/departure-list";
import { StationSections } from "./components/station-list";
import { describeError } from "./lib/errors";
import { splitStations, useFavorites, useStations } from "./lib/hooks";

export default function Command() {
  const { data, error, isLoading, reload } = useStations();
  const { routes } = useFavorites();
  const split = data && routes ? splitStations(data.stations, routes) : undefined;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search stations">
      {error && !data ? <ErrorView error={error} onRetry={reload} /> : null}
      {split && (
        <StationSections
          favorites={split.favorites}
          others={split.others}
          home={split.home}
          subtitle={data?.stale ? `Offline copy: ${describeError(data.error).title}` : split.homeWarning}
          actions={(station) => (
            <ActionPanel>
              <Action.Push
                title="Show Departures"
                icon={Icon.Train}
                target={<DepartureList station={{ id: station.id, name: station.name }} />}
              />
              <Action title="Reload Station List" icon={Icon.ArrowClockwise} onAction={reload} />
            </ActionPanel>
          )}
        />
      )}
    </List>
  );
}
