import { Action, ActionPanel, Detail, environment, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchRoute, fetchWarehouse } from "../api/details";
import { Parcel } from "../api/parcels";
import { parcelCard } from "../card/parcel-card";
import { PointKind } from "../utils/point";
import { RouteView } from "./route-view";

function pointImage(kind: PointKind): string {
  const file = readFileSync(join(environment.assetsPath, `point-${kind}.png`));
  return `data:image/png;base64,${file.toString("base64")}`;
}

export function ParcelView({ parcel }: { parcel: Parcel }) {
  // Separate requests: each block appears as soon as its own data arrives
  const destination = useCachedPromise(fetchWarehouse, [
    parcel.warehouseRef,
    parcel.settlementRef,
    parcel.warehouseNumber,
  ]);
  const origin = useCachedPromise(fetchWarehouse, [
    parcel.senderWarehouseRef,
    parcel.senderSettlementRef,
    parcel.senderWarehouseNumber,
  ]);
  const route = useCachedPromise(fetchRoute, [parcel.number], {
    failureToastOptions: { title: "Could not load the route" },
  });

  const data = { destination: destination.data, origin: origin.data, route: route.data ?? [] };
  const { latitude, longitude } = data.destination ?? {};
  const address = data.destination?.address ?? parcel.address;

  const card = parcelCard({ parcel, extras: data, pointImage, appearance: environment.appearance });
  const markdown = `![Parcel details](data:image/svg+xml;base64,${Buffer.from(card).toString("base64")})`;

  return (
    <Detail
      isLoading={destination.isLoading || origin.isLoading || route.isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Tracking Number" content={parcel.number} />
          {/* The second action gets the Cmd+Enter shortcut */}
          {data.route.length > 0 && (
            <Action.Push
              title="Show Full Route"
              icon={Icon.List}
              target={<RouteView parcel={parcel} route={data.route} />}
            />
          )}
          {address && <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Delivery Address" content={address} />}
          {latitude && longitude && (
            <Action.OpenInBrowser
              title="Open Delivery Point in Maps"
              icon={Icon.Pin}
              url={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
            />
          )}
          {parcel.senderPhone && (
            <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Sender Phone" content={parcel.senderPhone} />
          )}
          {parcel.recipientPhone && (
            <Action.CopyToClipboard
              icon={Icon.Clipboard}
              title="Copy Recipient Phone"
              content={parcel.recipientPhone}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
