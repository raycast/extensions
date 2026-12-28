import { Action, ActionPanel, List, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { useEffect, useRef, useState } from "react";
import { getLibrary, getStatus, play } from "./broadcasts";

export default function PlayStation() {
  const { data: library, isLoading: loading, error, revalidate } = useCachedPromise(getLibrary);
  const [starting, setStarting] = useState<string>();
  const selection = useRef(0);

  useEffect(
    () => () => {
      selection.current++;
    },
    [],
  );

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
    if (loading || error || library?.station !== name) return [];
    return [{ text: library.playing ? "Playing" : "Paused" }];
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
