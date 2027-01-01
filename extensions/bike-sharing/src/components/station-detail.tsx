import { Color, getPreferenceValues, Icon, List } from "@raycast/api";
import { FavoriteGroup } from "../favorites";
import { formatDistance } from "../geo";
import { CITYBIKES_URL, MAP_ATTRIBUTION, stationMapUrl } from "../map";
import { formatAge, parseTimestamp } from "../station-format";
import { countColor, NetworkFlags, occupancy } from "../station-ui";
import { StationRow } from "../station-rows";

interface StationDetailProps {
  row: StationRow;
  flags: NetworkFlags;
  /** The groups that contain the station. */
  groups: FavoriteGroup[];
}

export function StationDetail({ row, flags, groups }: StationDetailProps) {
  const { station, counts, online, distance } = row;
  const filled = occupancy(counts);
  const updated = parseTimestamp(station.timestamp);
  const count = (value: number) => ({ value: String(value), color: countColor(value) });

  return (
    <List.Item.Detail
      markdown={`![Map of ${station.name.replace(/[[\]]/g, "")}](${stationMapUrl(station)})\n\n*${MAP_ATTRIBUTION}*`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Station" text={station.name} />
          <List.Item.Detail.Metadata.Label
            title="Status"
            text={online ? { value: "Online", color: Color.Green } : { value: "Offline", color: Color.Red }}
          />
          <List.Item.Detail.Metadata.Separator />
          {flags.hasRegularBikes && (
            <List.Item.Detail.Metadata.Label title="Regular Bikes" icon={Icon.Bike} text={count(counts.regular)} />
          )}
          {flags.hasEbikes && (
            <List.Item.Detail.Metadata.Label title="Electric Bikes" icon={Icon.Bolt} text={count(counts.ebikes)} />
          )}
          {flags.hasDocks && (
            <List.Item.Detail.Metadata.Label
              title="Empty Docks"
              icon={Icon.ArrowDown}
              text={counts.docks === null ? "Unknown" : count(counts.docks)}
            />
          )}
          {filled !== undefined && counts.docks !== null && (
            <List.Item.Detail.Metadata.Label
              title="Occupancy"
              text={`${Math.round(filled * 100)}% (${counts.total} of ${counts.total + counts.docks})`}
            />
          )}
          <List.Item.Detail.Metadata.Separator />
          {distance !== undefined && (
            <List.Item.Detail.Metadata.Label
              title="Distance"
              text={formatDistance(distance, getPreferenceValues<Preferences.Check>().distanceUnit)}
            />
          )}
          {groups.length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Favorite Groups">
              {groups.map((group) => (
                <List.Item.Detail.Metadata.TagList.Item
                  key={group.id}
                  text={`${group.icon ?? "⭐"} ${group.name}`}
                  color={Color.Yellow}
                />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
          <List.Item.Detail.Metadata.Label title="Updated" text={updated ? formatAge(updated) : "Unknown"} />
          <List.Item.Detail.Metadata.Link title="Data" text="CityBikes" target={CITYBIKES_URL} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
