import {
  Action,
  ActionPanel,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { euro, mapsUrl } from "../core";
import {
  compactBrand,
  shortFuel,
  stationTooltip,
  updateTime,
} from "./presentation";
import { useFuelData } from "./use-fuel-data";

export default function FuelPrice() {
  const { data, isLoading, error, fuel, fuelLabel } = useFuelData();
  const best = data?.stations[0];
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Search Fuel Stations"
            onAction={() =>
              launchCommand({ name: "search", type: LaunchType.UserInitiated })
            }
          />
          <Action
            title="Configure Fuel Spain"
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Unable to Load Prices" : "No Fuel Stations"}
        subtitle={
          error?.message || "Check your municipality, radius, and fuel type."
        }
      />
      {best && data && (
        <Widget.Stats.Item
          id={best.id}
          title={`${shortFuel[fuel]} · ${compactBrand(best.name)} · ${updateTime(data.fetchedAt)}`}
          value={`${euro(best.price, 3)}/L`}
          isStale={data?.stale}
          tooltip={stationTooltip(best, fuelLabel, data)}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Get Directions in Maps"
                url={mapsUrl(best)}
              />
              <Action
                title="Search Fuel Stations"
                onAction={() =>
                  launchCommand({
                    name: "search",
                    type: LaunchType.UserInitiated,
                  })
                }
              />
            </ActionPanel>
          }
        />
      )}
    </Widget.Stats>
  );
}
