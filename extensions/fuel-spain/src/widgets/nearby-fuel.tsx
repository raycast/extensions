import {
  Action,
  ActionPanel,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { euro, mapsUrl } from "../core";
import { compactBrand, distanceLabel, stationTooltip } from "./presentation";
import { useFuelData } from "./use-fuel-data";

export default function NearbyFuel() {
  const { data, isLoading, error, fuelLabel } = useFuelData();
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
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
      {data?.stations.slice(0, 3).map((station) => (
        <Widget.List.Item
          key={station.id}
          id={station.id}
          title={compactBrand(station.name)}
          subtitle={distanceLabel(station.distance)}
          icon={
            station.price === data.stations[0]?.price && !data.stale
              ? "widget-fuel-best.png"
              : "widget-fuel.png"
          }
          accessories={[
            {
              text: `${data.stale ? "~ " : ""}${euro(station.price, 3)}/L`,
              tooltip: stationTooltip(station, fuelLabel, data),
            },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Get Directions in Maps"
                url={mapsUrl(station)}
              />
              <Action.CopyToClipboard
                title="Copy Price"
                content={`${euro(station.price, 3)}/L`}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
