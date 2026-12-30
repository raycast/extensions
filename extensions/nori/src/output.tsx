import { useEffect } from "react";
import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { request, watch } from "./nori";
import { Empty, perform, useRead } from "./ui";

export default function Output() {
  const { data, busy, error, refresh } = useRead(() => request("devices"));
  useEffect(() => {
    if (!error) return watch("outputs", refresh);
  }, [error, refresh]);
  return (
    <List isLoading={busy} searchBarPlaceholder="Choose where to play">
      <Empty title="No outputs available" error={error} refresh={refresh} />
      {data?.map((d) => (
        <List.Item
          key={d.id || "local"}
          title={d.title}
          subtitle={d.via ? "Via " + d.via : d.song}
          icon={d.id ? Icon.Speaker : Icon.Desktop}
          accessories={
            d.active ? [{ icon: Icon.Checkmark, text: "Current output" }] : []
          }
          actions={
            <ActionPanel>
              {!d.active && (
                <Action
                  title={
                    d.id
                      ? "Move Playback to " + d.title
                      : "Continue on This Mac"
                  }
                  onAction={async () => {
                    if (await perform(() => request("output", { id: d.id })))
                      await refresh();
                  }}
                />
              )}
              <Action
                title="Refresh Devices"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ))}
      {data?.length === 1 && (
        <List.Item
          title="No other devices found"
          subtitle="Open nori on another device with remote control enabled"
          icon={Icon.Info}
          actions={
            <ActionPanel>
              <Action title="Refresh Devices" onAction={refresh} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
