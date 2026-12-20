import { Action, ActionPanel, getPreferenceValues, Icon, List, showToast, Toast } from "@raycast/api";
import { FavoriteGroup, getGroupsContainingStation, removeStationFromGroup } from "../favorites";
import { formatDistance } from "../geo";
import { rowTitle, StationRow } from "../station-rows";
import { stationAccessories, stationIcon, totalAccessory, withGroupGap } from "../station-ui";
import { ListActions, StationActions, StationListContext } from "./station-actions";
import { StationDetail } from "./station-detail";

interface StationItemProps {
  /** Unique in the list: a station can be in more than one group. */
  id: string;
  row: StationRow;
  context: StationListContext;
}

export function StationItem({ id, row, context }: StationItemProps) {
  const { station, counts, online, distance } = row;
  const { isShowingDetail, flags, columns } = context;

  const accessories: List.Item.Accessory[] = isShowingDetail
    ? [totalAccessory(counts, online, columns)]
    : [
        ...(distance === undefined
          ? []
          : [
              {
                text: withGroupGap(formatDistance(distance, getPreferenceValues<Preferences.Check>().distanceUnit)),
                tooltip: "Straight-line distance from your location",
              },
            ]),
        ...stationAccessories(counts, online, flags, columns),
      ];

  return (
    <List.Item
      id={id}
      title={rowTitle(row)}
      subtitle={row.customName && !isShowingDetail ? station.name : undefined}
      keywords={[...station.name.split(/[\s,/|()-]+/), String(station.extra.uid ?? "")].filter(Boolean)}
      icon={stationIcon(counts, online)}
      accessories={accessories}
      detail={
        isShowingDetail ? (
          <StationDetail row={row} flags={flags} groups={getGroupsContainingStation(context.groups, station.id)} />
        ) : undefined
      }
      actions={<StationActions row={row} context={context} />}
    />
  );
}

/** A favorite that the network does not list. The person can remove it from the group. */
export function MissingStationItem({
  id,
  stationId,
  group,
  context,
}: {
  id: string;
  stationId: string;
  group: FavoriteGroup;
  context: StationListContext;
}) {
  return (
    <List.Item
      id={id}
      title="Unknown Station"
      subtitle={context.isShowingDetail ? undefined : "The network does not list this station"}
      icon={Icon.QuestionMarkCircle}
      detail={
        context.isShowingDetail ? (
          <List.Item.Detail markdown={`The network does not list this station.\n\nStation ID: \`${stationId}\``} />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action
            title="Remove from Group"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={async () => {
              await removeStationFromGroup(context.network?.id ?? "", group.id, stationId);
              await context.onGroupsChanged();
              await showToast({ style: Toast.Style.Success, title: `Removed from ${group.name}` });
            }}
          />
          <ListActions context={context} />
        </ActionPanel>
      }
    />
  );
}
