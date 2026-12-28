import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import type { CityBikesNetwork } from "../api";
import { FavoriteGroup } from "../favorites";
import { Coordinates } from "../geo";
import { appleMapsUrl, googleMapsUrl } from "../map";
import { rowTitle, StationRow } from "../station-rows";
import { ColumnDigits, countSummary, NetworkFlags } from "../station-ui";
import { FavoriteGroupsSubmenu, ManageGroupsList } from "./favorite-groups";
import { LocationForm, RenameStationForm } from "./forms";
import { NetworkPicker } from "./network-picker";

/** The state of the command and the changes that its actions can make. */
export interface StationListContext {
  network?: CityBikesNetwork;
  flags: NetworkFlags;
  columns: ColumnDigits;
  groups: FavoriteGroup[];
  location?: Coordinates;
  isShowingDetail: boolean;
  isShowingOffline: boolean;
  onToggleDetail: () => void;
  onToggleOffline: () => void;
  onRefresh: () => void;
  onRename: (stationId: string, name: string) => Promise<void>;
  onRemoveRename: (stationId: string) => Promise<void>;
  onGroupsChanged: () => Promise<void>;
  onSelectNetwork: (network: CityBikesNetwork) => Promise<void>;
  onClearNetwork: () => Promise<void>;
  onUseCurrentLocation: () => Promise<void>;
  onSetLocation: (location: Coordinates) => Promise<void>;
  onClearLocation: () => Promise<void>;
}

export function MapActions({ station }: { station: Coordinates }) {
  return (
    <>
      <Action.OpenInBrowser title="Open in Apple Maps" icon={Icon.Map} url={appleMapsUrl(station)} />
      <Action.OpenInBrowser title="Open in Google Maps" icon={Icon.Globe} url={googleMapsUrl(station)} />
    </>
  );
}

export function ChangeNetworkAction({ context }: { context: StationListContext }) {
  return (
    <Action.Push
      title={context.network ? "Change Network…" : "Choose Network…"}
      icon={Icon.Globe}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      target={
        <NetworkPicker current={context.network} onSelect={context.onSelectNetwork} onClear={context.onClearNetwork} />
      }
    />
  );
}

/** Actions that apply to the whole list. They are the same for all stations and for the empty view. */
export function ListActions({ context }: { context: StationListContext }) {
  return (
    <>
      <ActionPanel.Section title="View">
        <Action
          title={context.isShowingDetail ? "Hide Details" : "Show Details"}
          icon={Icon.AppWindowSidebarRight}
          shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          onAction={context.onToggleDetail}
        />
        <Action
          title={context.isShowingOffline ? "Hide Offline Stations" : "Show Offline Stations"}
          icon={context.isShowingOffline ? Icon.EyeDisabled : Icon.Eye}
          onAction={context.onToggleOffline}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={context.onRefresh}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Location">
        <Action
          title="Use Current Location"
          icon={Icon.Compass}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          onAction={context.onUseCurrentLocation}
        />
        <Action.Push
          title="Set Location Manually…"
          icon={Icon.Pin}
          target={<LocationForm location={context.location} onSubmit={context.onSetLocation} />}
        />
        {context.location && (
          <Action title="Clear Location" icon={Icon.XMarkCircle} onAction={context.onClearLocation} />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Network">
        <ChangeNetworkAction context={context} />
      </ActionPanel.Section>
    </>
  );
}

export function StationActions({ row, context }: { row: StationRow; context: StationListContext }) {
  const { station, counts } = row;
  const networkId = context.network?.id ?? "";

  return (
    <ActionPanel>
      <ActionPanel.Section title={rowTitle(row)}>
        <MapActions station={station} />
        <FavoriteGroupsSubmenu
          stationId={station.id}
          stationName={rowTitle(row)}
          groups={context.groups}
          networkId={networkId}
          onChanged={context.onGroupsChanged}
        />
        <Action.Push
          title="Rename Station…"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={
            <RenameStationForm
              stationName={station.name}
              customName={row.customName}
              onSubmit={(name) => context.onRename(station.id, name)}
            />
          }
        />
        {row.customName && (
          <Action
            title="Remove Custom Name"
            icon={Icon.XMarkCircle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
            onAction={() => context.onRemoveRename(station.id)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard
          title="Copy Station Name"
          content={station.name}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
        <Action.CopyToClipboard title="Copy Coordinates" content={`${station.latitude}, ${station.longitude}`} />
        <Action.CopyToClipboard
          title="Copy Summary"
          content={`${station.name}: ${row.online ? countSummary(counts, context.flags) : "offline"}`}
        />
      </ActionPanel.Section>
      <ListActions context={context} />
      <ActionPanel.Section title="Favorites">
        <Action.Push
          title="Manage Favorite Groups…"
          icon={Icon.Star}
          target={<ManageGroupsList networkId={networkId} onChanged={context.onGroupsChanged} />}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
