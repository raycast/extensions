import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  open,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { fetchWarehouse } from "../api/details";
import { Parcel } from "../api/parcels";
import { loadSnapshot, readSnapshot, withDeadline } from "../api/snapshot";
import { statusBadge } from "../card/statuses";
import { activeParcels, dueLabel, parcelTitle, pointLabel } from "../utils/active";
import { pointKind } from "../utils/point";
import { STAGES } from "../utils/stages";

// Cached parcels younger than this are shown without calling the API
const MAX_AGE = 10 * 60 * 1000;
const MAPS_DEADLINE = 20_000;

function openMyParcels(parcel?: Parcel) {
  return launchCommand({ name: "my-parcels", type: LaunchType.UserInitiated, context: { parcel } });
}

async function openInMaps(parcel: Parcel) {
  const warehouse = await withDeadline(
    fetchWarehouse(parcel.warehouseRef, parcel.settlementRef, parcel.warehouseNumber),
    MAPS_DEADLINE,
  );
  if (!warehouse?.latitude || !warehouse.longitude) throw new Error("The delivery point has no location");
  await open(`https://www.google.com/maps/search/?api=1&query=${warehouse.latitude},${warehouse.longitude}`);
}

export default function ActiveParcels() {
  const { layout, direction, hideNames } = getPreferenceValues<Preferences.Widgets.ActiveParcels>();
  const isForced = useRef(false);
  const { data, isLoading, revalidate } = usePromise(async () => {
    const maxAge = isForced.current ? 0 : MAX_AGE;
    isForced.current = false;
    return loadSnapshot(maxAge);
  });

  const snapshot = data?.snapshot ?? readSnapshot();
  const parcels = activeParcels(snapshot?.parcels ?? [], direction);
  const updated = snapshot?.completeAt
    ? new Date(snapshot.completeAt).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : undefined;

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={async () => {
        isForced.current = true;
        await revalidate();
      }}
    />
  );
  const openList = <Action title="Open My Parcels" icon={Icon.List} onAction={() => openMyParcels()} />;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={layout}
      actions={
        <ActionPanel>
          {openList}
          {refresh}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={data?.error ? "Could not update" : "No active parcels"} subtitle={data?.error} />
      {parcels.slice(0, 12).map((parcel, index) => {
        const badge = statusBadge(parcel.statusCode, pointKind(parcel) === "postomat", parcel.status);
        const color = STAGES.find((item) => item.stage === parcel.stage)?.color ?? Color.SecondaryText;
        const due = dueLabel(parcel);

        return (
          <Widget.List.Item
            key={parcel.number}
            id={parcel.number}
            icon={{
              value: { source: `status-${badge.icon ?? "clock"}.svg`, tintColor: color },
              tooltip: updated ? `${badge.label} · updated at ${updated}` : badge.label,
            }}
            title={parcelTitle(parcel, hideNames)}
            subtitle={pointLabel(parcel)}
            accessories={[
              ...(index === 0 && data?.error
                ? [{ icon: Icon.Warning, tooltip: `Could not update: ${data.error}` }]
                : []),
              ...(due ? [{ text: due.text, tooltip: due.tooltip }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action title="Show Parcel" icon={Icon.Box} onAction={() => openMyParcels(parcel)} />
                <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Tracking Number" content={parcel.number} />
                {parcel.warehouseNumber && (
                  <Action title="Open Delivery Point in Maps" icon={Icon.Pin} onAction={() => openInMaps(parcel)} />
                )}
                {openList}
                {refresh}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
