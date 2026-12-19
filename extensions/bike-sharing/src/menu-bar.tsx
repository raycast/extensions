import { Color, getPreferenceValues, Icon, Keyboard, MenuBarExtra, open, openCommandPreferences } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { emptyState, openCheckCommand, OPEN_COMMAND_TITLE } from "./components/widget-shared";
import { appleMapsUrl } from "./map";
import { countSummary, stationIcon } from "./station-ui";
import { FavoriteStationsState, loadFavoriteStations } from "./widget-loader";

/**
 * Throws the failures, so the hook keeps the last stations that loaded.
 * The menu shows every station of the group: only the widgets have a size limit.
 */
async function loadStations(group: string | undefined, fresh: boolean): Promise<FavoriteStationsState> {
  const state = await loadFavoriteStations(group, { fresh, limit: Infinity });
  if (state.kind === "error") throw new Error(state.message);
  return state;
}

export default function MenuBar() {
  const { group } = getPreferenceValues<Preferences.MenuBar>();
  // Refresh skips the copy that the widgets share. The automatic runs use it. A ref, so the cache key stays [group].
  const isRefresh = useRef(false);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (preferredGroup: string | undefined) => loadStations(preferredGroup, isRefresh.current),
    [group],
    {
      // The menu shows the failure. A toast would appear every five minutes without a connection.
      onError: (failure) => console.error("Could not load stations:", failure.message),
    },
  );

  const ready = data?.kind === "ready" && data.stations.length > 0 ? data : undefined;
  const total = ready?.stations.reduce((sum, station) => sum + (station.online ? station.total : 0), 0);
  const updateError = error?.message ?? ready?.updateError;
  const empty = emptyState(data ?? (error ? { kind: "error", message: error.message } : undefined), "command settings");

  return (
    <MenuBarExtra
      icon={Icon.Bike}
      title={total === undefined ? undefined : String(total)}
      tooltip={ready ? `Bikes available in ${ready.groupName}` : "Favorite bikes"}
      isLoading={isLoading}
    >
      {ready ? (
        <MenuBarExtra.Section title={updateError ? `${ready.groupName} (not updated)` : ready.groupName}>
          {ready.stations.map((station) => (
            <MenuBarExtra.Item
              key={station.id}
              icon={stationIcon(station, station.online)}
              title={station.name}
              subtitle={station.online ? countSummary(station, ready) : "Offline"}
              tooltip="Open in Apple Maps"
              onAction={() => open(appleMapsUrl(station))}
            />
          ))}
        </MenuBarExtra.Section>
      ) : (
        !isLoading && (
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title={empty.title} subtitle={empty.subtitle} />
          </MenuBarExtra.Section>
        )
      )}
      {updateError && ready && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            icon={{ source: Icon.Warning, tintColor: Color.Yellow }}
            title="Could not update"
            tooltip={updateError}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => {
            isRefresh.current = true;
            revalidate();
          }}
        />
        <MenuBarExtra.Item
          title={OPEN_COMMAND_TITLE}
          icon={Icon.List}
          onAction={async () => {
            try {
              await openCheckCommand();
            } catch (failure) {
              await showFailureToast(failure, { title: "Could not open Search Stations" });
            }
          }}
        />
        <MenuBarExtra.Item title="Choose Group…" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
