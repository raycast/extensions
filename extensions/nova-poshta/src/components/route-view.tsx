import { Action, ActionPanel, Detail, environment } from "@raycast/api";
import { RouteStop } from "../api/details";
import { Parcel } from "../api/parcels";
import { routeCard } from "../card/parcel-card";

export function RouteView({ parcel, route }: { parcel: Parcel; route: RouteStop[] }) {
  const card = routeCard({ parcel, route, appearance: environment.appearance });

  return (
    <Detail
      markdown={`![Route](data:image/svg+xml;base64,${Buffer.from(card).toString("base64")})`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Tracking Number" content={parcel.number} />
        </ActionPanel>
      }
    />
  );
}
