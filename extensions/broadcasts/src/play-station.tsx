import { Action, ActionPanel, Cache, List, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { getLibrary, play, type Status } from "./broadcasts";
import { command, reportError } from "./feedback";

const cache = new Cache();
const stationsKey = "stations";

function cachedLibrary(): { stations: string[] } | undefined {
  try {
    const stations = JSON.parse(cache.get(stationsKey) ?? "null");
    if (Array.isArray(stations) && stations.every((name) => typeof name === "string")) {
      return { stations };
    }
  } catch {
    // Ignore unreadable entries and fetch the library normally.
  }
}

export default function PlayStation() {
  const [library, setLibrary] = useState<({ stations: string[] } & Partial<Status>) | undefined>(cachedLibrary);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    try {
      const fresh = await getLibrary();
      setLibrary(fresh);
      try {
        cache.set(stationsKey, JSON.stringify(fresh.stations));
      } catch (error) {
        console.warn("Could not cache stations", error);
      }
    } catch (error) {
      await reportError(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const reload = <Action title="Refresh Stations" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />;
  return (
    <List isLoading={loading} searchBarPlaceholder="Search stations…">
      {!loading && !library?.stations.length && (
        <List.EmptyView
          title={library ? "No Saved Stations" : "Could Not Load Stations"}
          description={
            library ? "Add a station in Broadcasts, then refresh." : "Check Automation permissions for Raycast."
          }
          actions={<ActionPanel>{reload}</ActionPanel>}
        />
      )}
      {library?.stations.map((name, index) => (
        <List.Item
          key={index}
          title={name}
          accessories={library.station === name ? [{ text: library.playing ? "Playing" : "Paused" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Play Station"
                onAction={() =>
                  command(async () => {
                    await play(name);
                    return "Playing " + name;
                  })
                }
              />
              {reload}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
