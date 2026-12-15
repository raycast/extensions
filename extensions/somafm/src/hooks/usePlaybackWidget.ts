import { LaunchType, LocalStorage, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import type { Station } from "../types/station";
import { EMPTY_MENU_STATE, loadMenuState } from "../utils/menu-state";
import { findStationForStream, refreshMenuBar, stopPlayback } from "../utils/playback";
import { playStation } from "../utils/player";

const LAST_CHANGE = "somafm-widget-change";

export function usePlaybackWidget() {
  const lastChange = useRef(Date.now());
  // Raycast restarts hidden widgets. Seed the offline fallback from the last completed run.
  const lastStations = useRef<Station[]>([]);
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    () => loadMenuState(lastStations.current),
    [],
    {
      initialData: EMPTY_MENU_STATE,
      keepPreviousData: true,
      // Automatic widget runs cannot show failure toasts.
      onError: () => {},
    },
  );
  if (data.stations.length > 0) lastStations.current = data.stations;

  useEffect(() => {
    // The two cards run separately. Check a small marker while visible so a stop on
    // one card reaches the other without polling VLC or SomaFM every second.
    const changes = setInterval(async () => {
      const changed = await LocalStorage.getItem<number>(LAST_CHANGE).catch(() => undefined);
      if (changed && changed > lastChange.current) {
        lastChange.current = changed;
        await revalidate();
      }
    }, 1000);
    const songs = setInterval(revalidate, 30_000);
    return () => {
      clearInterval(changes);
      clearInterval(songs);
    };
  }, [revalidate]);

  async function notifyChange() {
    lastChange.current = Date.now();
    await LocalStorage.setItem(LAST_CHANGE, lastChange.current);
  }

  async function stop() {
    await mutate(stopPlayback().then(notifyChange));
    await refreshMenuBar();
  }

  const stream = data.streams[0];
  return {
    data,
    isLoading,
    unavailable: Boolean(error) || data.stations.length === 0,
    stream,
    current: stream && findStationForStream(data.stations, stream.streamUrl),
    browse: () => launchCommand({ name: "browse-stations", type: LaunchType.UserInitiated }),
    play: (station: Station) => mutate(playStation(station).then(notifyChange)),
    stop,
    revalidate,
  };
}
