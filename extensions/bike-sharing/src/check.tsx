import { ActionPanel, Clipboard, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, useLocalStorage } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import {
  CityBikesNetwork,
  CORE_LOCATION_INSTALL_COMMAND,
  CoreLocationCLIMissingError,
  getCurrentLocation,
  getStations,
} from "./api";
import { networkName } from "./components/network-picker";
import { ChangeNetworkAction, ListActions, StationListContext } from "./components/station-actions";
import { MissingStationItem, StationItem } from "./components/station-item";
import { listFavoriteGroups } from "./favorites";
import { Coordinates } from "./geo";
import { networkHasDocks, networkHasEbikes, networkHasRegularBikes } from "./station-data";
import { buildStationRows, SortOption, sortRows } from "./station-rows";
import { columnDigits } from "./station-ui";

const NO_RENAMES: Record<string, string> = {};

export default function Command() {
  // The widgets and the menu bar command read the first two keys too.
  const network = useLocalStorage<CityBikesNetwork>("citybikesNetwork");
  const renames = useLocalStorage<Record<string, string>>("stationRenames");
  const location = useLocalStorage<Coordinates>("userLocation");
  const sort = useLocalStorage<SortOption>("sortBy");
  const detail = useLocalStorage<boolean>("isShowingDetail");
  const offline = useLocalStorage<boolean>("isShowingOffline");
  const [isLocating, setIsLocating] = useState(false);
  const hasSortMenuReported = useRef(false);
  const [searchText, setSearchText] = useState("");

  const networkId = network.value?.id?.trim() ?? "";
  const stations = useCachedPromise(getStations, [networkId], {
    execute: networkId !== "",
    failureToastOptions: { title: "Could not load stations" },
  });
  const favorites = useCachedPromise(listFavoriteGroups, [networkId], { execute: networkId !== "" });

  const stationData = networkId ? stations.data : undefined;
  const groups = (networkId && favorites.data) || [];
  const flags = useMemo(
    () => ({
      hasEbikes: networkHasEbikes(stationData ?? []),
      hasRegularBikes: networkHasRegularBikes(stationData ?? []),
      hasDocks: networkHasDocks(stationData ?? []),
    }),
    [stationData],
  );

  const savedSort = sort.value ?? "name";
  const isSortAvailable =
    (savedSort !== "distance" || location.value !== undefined) &&
    (savedSort !== "ebikes" || flags.hasEbikes) &&
    (savedSort !== "regular" || flags.hasRegularBikes) &&
    (savedSort !== "docks" || flags.hasDocks);
  const sortBy = isSortAvailable ? savedSort : "name";

  const rows = useMemo(
    () => sortRows(buildStationRows(stationData ?? [], renames.value ?? NO_RENAMES, location.value), sortBy),
    [stationData, renames.value, location.value, sortBy],
  );
  const rowById = useMemo(() => new Map(rows.map((row) => [row.station.id, row])), [rows]);

  const columns = useMemo(() => columnDigits(rows.filter((row) => row.online).map((row) => row.counts)), [rows]);

  async function setLocation(coordinates: Coordinates) {
    await location.setValue(coordinates);
    await sort.setValue("distance");
    await showToast({ style: Toast.Style.Success, title: "Location Set", message: "Nearest stations first" });
  }

  async function locate() {
    // While this runs, the dropdown shows "Distance". After a failure it goes back to the previous order.
    setIsLocating(true);
    try {
      await showToast({ style: Toast.Style.Animated, title: "Getting your location…" });
      await setLocation(await getCurrentLocation());
    } catch (error) {
      if (error instanceof CoreLocationCLIMissingError) {
        await showFailureToast(error, {
          title: "CoreLocationCLI Is Not Installed",
          primaryAction: {
            title: "Copy Install Command",
            onAction: async (toast) => {
              await Clipboard.copy(CORE_LOCATION_INSTALL_COMMAND);
              await toast.hide();
            },
          },
        });
      } else {
        await showFailureToast(error, { title: "Could not get your location" });
      }
    } finally {
      setIsLocating(false);
    }
  }

  async function changeSort(next: SortOption) {
    // When the dropdown appears, Raycast calls onChange with its first item ("name"), not with our value.
    // Ignore that call, so that it does not replace the saved order.
    const isFirstCall = !hasSortMenuReported.current;
    hasSortMenuReported.current = true;
    if (isFirstCall && next === "name") return;
    if (isLocating || next === sortBy) return;
    if (next === "distance" && !location.value) await locate();
    else await sort.setValue(next);
  }

  const context: StationListContext = {
    network: networkId ? network.value : undefined,
    flags,
    columns,
    groups,
    location: location.value,
    isShowingDetail: detail.value ?? false,
    isShowingOffline: offline.value ?? false,
    onToggleDetail: () => detail.setValue(!detail.value),
    onToggleOffline: () => offline.setValue(!offline.value),
    onRefresh: () => stations.revalidate(),
    onRename: async (stationId, name) => {
      await renames.setValue({ ...renames.value, [stationId]: name });
      await showToast({ style: Toast.Style.Success, title: "Station Renamed", message: name });
    },
    onRemoveRename: async (stationId) => {
      const next = { ...renames.value };
      delete next[stationId];
      await renames.setValue(next);
      await showToast({ style: Toast.Style.Success, title: "Custom Name Removed" });
    },
    onGroupsChanged: async () => {
      await favorites.revalidate();
    },
    onSelectNetwork: async (next) => {
      await network.setValue(next);
      await showToast({ style: Toast.Style.Success, title: "Network Changed", message: networkName(next) });
    },
    onClearNetwork: async () => {
      await network.removeValue();
      await showToast({ style: Toast.Style.Success, title: "Network Cleared" });
    },
    onUseCurrentLocation: locate,
    onSetLocation: setLocation,
    onClearLocation: async () => {
      await location.removeValue();
      await showToast({ style: Toast.Style.Success, title: "Location Cleared" });
    },
  };

  const isLoadingNetwork = network.isLoading && !network.value;
  const isLoading = isLoadingNetwork || isLocating || (networkId !== "" && stations.isLoading);
  const hasStations = rows.length > 0;
  // Show the dropdown only after the saved order loads, so that it never shows a temporary "name".
  const showsSortMenu = hasStations && !sort.isLoading && !location.isLoading;
  if (!showsSortMenu) hasSortMenuReported.current = false;

  const favoriteIds = new Set(groups.flatMap((group) => group.stationIds));
  const otherRows = rows.filter((row) => !favoriteIds.has(row.station.id));
  const onlineRows = otherRows.filter((row) => row.online);
  const offlineRows = context.isShowingOffline ? otherRows.filter((row) => !row.online) : [];
  // Raycast filters the rows itself, so a count before filtering would be wrong during a search.
  const sectionCount = (count: number) => (searchText ? undefined : String(count));

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={context.isShowingDetail && hasStations}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={context.network ? `Search ${networkName(context.network)} stations` : "Search stations"}
      searchBarAccessory={
        showsSortMenu ? (
          <List.Dropdown
            tooltip="Sort Stations"
            value={isLocating ? "distance" : sortBy}
            onChange={(value) => changeSort(value as SortOption)}
          >
            <List.Dropdown.Section title="Sort By">
              <List.Dropdown.Item title="Name" value="name" icon={Icon.Text} />
              <List.Dropdown.Item title="Distance" value="distance" icon={Icon.Pin} />
              {flags.hasRegularBikes && (
                <List.Dropdown.Item title="Most Regular Bikes" value="regular" icon={Icon.Bike} />
              )}
              {flags.hasEbikes && <List.Dropdown.Item title="Most Electric Bikes" value="ebikes" icon={Icon.Bolt} />}
              <List.Dropdown.Item title="Most Bikes" value="total" icon={Icon.BarChart} />
              {flags.hasDocks && <List.Dropdown.Item title="Most Empty Docks" value="docks" icon={Icon.ArrowDown} />}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      <EmptyView context={context} isLoading={isLoading} hasStations={hasStations} error={stations.error} />
      {hasStations &&
        groups
          .filter((group) => group.stationIds.length > 0)
          .map((group) => (
            <List.Section
              key={group.id}
              title={`${group.icon ?? "⭐"} ${group.name}`}
              subtitle={sectionCount(group.stationIds.length)}
            >
              {/* The stations of a group follow the sort order. Stations that the network no longer lists go last. */}
              {rows
                .filter((row) => group.stationIds.includes(row.station.id))
                .map((row) => {
                  const id = `${group.id}:${row.station.id}`;
                  return <StationItem key={id} id={id} row={row} context={context} />;
                })}
              {group.stationIds
                .filter((stationId) => !rowById.has(stationId))
                .map((stationId) => {
                  const id = `${group.id}:${stationId}`;
                  return <MissingStationItem key={id} id={id} stationId={stationId} group={group} context={context} />;
                })}
            </List.Section>
          ))}
      <List.Section title="Stations" subtitle={sectionCount(onlineRows.length)}>
        {onlineRows.map((row) => (
          <StationItem key={row.station.id} id={row.station.id} row={row} context={context} />
        ))}
      </List.Section>
      <List.Section title="Offline" subtitle={sectionCount(offlineRows.length)}>
        {offlineRows.map((row) => (
          <StationItem key={row.station.id} id={row.station.id} row={row} context={context} />
        ))}
      </List.Section>
    </List>
  );
}

function EmptyView({
  context,
  isLoading,
  hasStations,
  error,
}: {
  context: StationListContext;
  isLoading: boolean;
  hasStations: boolean;
  /** The failure of the last download. The view shows its message. */
  error?: Error;
}) {
  const actions = (
    <ActionPanel>
      <ListActions context={context} />
    </ActionPanel>
  );

  if (hasStations) {
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No Stations Found"
        description="Try a different street, or show the offline stations."
        actions={actions}
      />
    );
  }
  if (isLoading) return <List.EmptyView icon={Icon.Bike} title="Loading Stations…" />;
  if (!context.network) {
    return (
      <List.EmptyView
        icon={Icon.Globe}
        title="Choose Your City"
        description="Press ↵ to choose a bike-share network."
        actions={
          <ActionPanel>
            <ChangeNetworkAction context={context} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.EmptyView
      icon={error ? Icon.WifiDisabled : Icon.Bike}
      title={error ? "Could Not Load Stations" : "No Stations"}
      description={error ? `${error.message} Refresh with ⌘R.` : "This network does not list any stations."}
      actions={actions}
    />
  );
}
