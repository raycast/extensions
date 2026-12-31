import { Action, ActionPanel, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { FavoriteStationsState, loadFavoriteStations } from "../widget-loader";

/** "Not updated since 09:41", for stations that are the last copy. Undefined when the stations are current. */
export function staleText(state: FavoriteStationsState | undefined): string | undefined {
  if (state?.kind !== "ready" || !state.updateError) return undefined;
  const time = state.savedAt
    ? new Date(state.savedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : undefined;
  return time ? `Not updated since ${time}` : "Not updated";
}

export const OPEN_COMMAND_TITLE = "Open Station List";

export function openCheckCommand() {
  return launchCommand({ name: "check", type: LaunchType.UserInitiated });
}

/** Loads the favorite stations when the widget runs, and again on `reload`. */
export function useFavoriteStations(group: string | undefined) {
  const [state, setState] = useState<FavoriteStationsState>();
  const [isLoading, setIsLoading] = useState(true);
  const [reloadCount, setReloadCount] = useState(0);
  const isReload = reloadCount > 0;

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    // loadFavoriteStations returns its failures; it does not reject.
    // Reload skips the copy that the widgets share. The automatic runs use it.
    loadFavoriteStations(group, { fresh: isReload }).then((next) => {
      if (!isCurrent) return;
      setState(next);
      setIsLoading(false);
    });
    return () => {
      isCurrent = false;
    };
  }, [group, reloadCount, isReload]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  return { state, isLoading, reload };
}

/** What to show when there are no stations. The text also says how to correct it. */
export function emptyState(
  state: FavoriteStationsState | undefined,
  settingsName = "widget settings",
): { title: string; subtitle?: string } {
  switch (state?.kind) {
    case "no-network":
      return { title: "No network selected", subtitle: "Choose a network in Search Stations" };
    case "group-not-found":
      return { title: `No group named "${state.name}"`, subtitle: `Change the group in the ${settingsName}` };
    case "error":
      return { title: "Could not load stations", subtitle: state.message };
    case "ready":
      return {
        title: `No stations in ${state.groupName}`,
        subtitle: "The network does not list the stations of this group",
      };
    default:
      return { title: "No favorite stations", subtitle: "Add stations to a favorite group in Search Stations" };
  }
}

export function WidgetActions({ onReload }: { onReload: () => void }) {
  return (
    <ActionPanel>
      <Action title={OPEN_COMMAND_TITLE} icon={Icon.List} onAction={openCheckCommand} />
      <Action title="Reload" icon={Icon.ArrowClockwise} onAction={onReload} />
    </ActionPanel>
  );
}
