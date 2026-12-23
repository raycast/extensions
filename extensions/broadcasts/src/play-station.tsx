import { Action, ActionPanel, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getLibrary, play } from "./broadcasts";
import { command } from "./feedback";

export default function PlayStation() {
  const { data: library, isLoading: loading, error, revalidate } = useCachedPromise(getLibrary);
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
          accessories={
            !loading && !error && library.station === name ? [{ text: library.playing ? "Playing" : "Paused" }] : []
          }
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
