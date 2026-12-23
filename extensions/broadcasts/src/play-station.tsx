import { Action, ActionPanel, List, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { useEffect, useRef, useState } from "react";
import { getLibrary, getStatus, play, type Status } from "./broadcasts";

export default function PlayStation() {
  const { data: library, isLoading: loading, error, revalidate } = useCachedPromise(getLibrary);
  const [starting, setStarting] = useState<string>();
  const [liveStatus, setLiveStatus] = useState<Status>();
  const selection = useRef(0);

  useEffect(
    () => () => {
      selection.current++;
    },
    [],
  );

  const trackPlayback = !loading && !error && starting === undefined && !!library?.stations.length;
  useEffect(() => {
    if (!trackPlayback) return;
    let stopped = false;
    let timer = setTimeout(refreshStatus, 1500);

    async function refreshStatus() {
      try {
        const next = await getStatus();
        if (stopped) return;
        setLiveStatus((previous) =>
          previous?.station === next.station && previous.playing === next.playing ? previous : next,
        );
      } catch {
        // Keep the last known status and retry quietly after a transient automation error.
      }
      if (!stopped) timer = setTimeout(refreshStatus, 1500);
    }

    return () => {
      stopped = true;
      clearTimeout(timer);
      setLiveStatus(undefined);
    };
  }, [trackPlayback]);

  async function playStation(name: string) {
    const id = ++selection.current;
    setStarting(name);
    try {
      await play(name);
      // Broadcasts can report the new station before its stream starts.
      for (const wait of [250, 500, 1000, 2000, 3000, 4000]) {
        if (id !== selection.current) return;
        await delay(wait);
        if (id !== selection.current) return;
        const status = await getStatus();
        if (status.station === name && status.playing) break;
      }
      if (id === selection.current) await revalidate();
    } catch (error) {
      if (id === selection.current) await showFailureToast(error, { title: "Could Not Play Station" });
    } finally {
      if (id === selection.current) setStarting(undefined);
    }
  }

  function playbackAccessories(name: string) {
    if (starting !== undefined) return starting === name ? [{ text: "Connecting…" }] : [];
    const status = liveStatus ?? library;
    if (loading || error || status?.station !== name) return [];
    return [{ text: status.playing ? "Playing" : "Paused" }];
  }

  const reload = <Action title="Refresh Stations" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={revalidate} />;
  return (
    <List isLoading={loading} searchBarPlaceholder="Search stations…">
      {!loading && !library?.stations.length && (
        <List.EmptyView
          title={error ? "Could Not Load Stations" : "No Saved Stations"}
          description={
            error
              ? "Check Automation permissions for Raycast, then refresh."
              : "Add a station in Broadcasts, then refresh."
          }
          actions={<ActionPanel>{reload}</ActionPanel>}
        />
      )}
      {library?.stations.map((name, index) => (
        <List.Item
          key={index}
          title={name}
          accessories={playbackAccessories(name)}
          actions={
            <ActionPanel>
              <Action title="Play Station" onAction={() => playStation(name)} />
              {reload}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
