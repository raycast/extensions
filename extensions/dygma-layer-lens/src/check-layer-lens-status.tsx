import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import type { LensStatus } from "../assets/lens.mts";
import { executeLens, run } from "./command";

function AutoShowDuration({ saved }: { saved: number }) {
  return (
    <List navigationTitle="Auto-Show Duration" searchBarPlaceholder="Filter durations…">
      <List.Section title="Show on Layer Change" subtitle="Returning to the base layer ends the preview early">
        {Array.from({ length: 10 }, (_, index) => index + 1).map((seconds) => (
          <List.Item
            key={seconds}
            title={seconds === 1 ? "1 Second" : `${seconds} Seconds`}
            icon={{ source: Icon.Clock, tintColor: Color.Blue }}
            accessories={saved === seconds ? [{ tag: { value: "Saved", color: Color.Green } }] : []}
            actions={
              <ActionPanel>
                <Action
                  title="Enable Auto-Show for This Duration"
                  icon={Icon.Layers}
                  onAction={() => run("enable-auto", String(seconds))}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function Command() {
  const [status, setStatus] = useState<LensStatus>();
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const refresh = useCallback(async () => {
    try {
      setStatus(JSON.parse(await executeLens("status")));
      setNow(Date.now());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check the Layer Lens settings in Bazecor.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  const until = status?.until;
  useEffect(() => {
    if (!until) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    const timeout = setTimeout(refresh, Math.max(1000, until - Date.now() + 800));
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [until, refresh]);

  const reload = (
    <Action
      title="Refresh Status"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={refresh}
    />
  );
  if (!status || error) {
    return (
      <List isLoading={!error} searchBarPlaceholder="Search Layer Lens…">
        {error && (
          <List.EmptyView
            title="Layer Lens Unavailable"
            description={error}
            icon="icon.png"
            actions={<ActionPanel>{reload}</ActionPanel>}
          />
        )}
      </List>
    );
  }

  const remaining = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
  const mode = until ? `${remaining}s left` : status.pinned ? "Pinned" : "Unpinned";
  const seconds = status.durationMs / 1000;
  const pin = <Action title="Show Layer Lens" icon={Icon.Pin} onAction={() => run("show")} />;
  const hide = <Action title="Hide Layer Lens" icon={Icon.EyeDisabled} onAction={() => run("hide")} />;
  const auto = status.autoShow ? (
    <Action title="Disable Auto-Show" icon={Icon.EyeDisabled} onAction={() => run("disable-auto")} />
  ) : (
    <Action title="Enable Auto-Show" icon={Icon.Layers} onAction={() => run("enable-auto")} />
  );
  const duration = (
    <Action.Push title="Choose Auto-Show Duration" icon={Icon.Clock} target={<AutoShowDuration saved={seconds} />} />
  );
  const previews = [5, 10, 30, 60];

  return (
    <List searchBarPlaceholder="Search Layer Lens controls…">
      <List.Section title="Current Layer">
        <List.Item
          title="Keyboard Overlay"
          icon={{ source: Icon.Keyboard, tintColor: "#50D5BC" }}
          accessories={[
            { tag: { value: mode, color: until ? Color.Orange : status.pinned ? Color.Green : Color.SecondaryText } },
          ]}
          actions={
            <ActionPanel>
              {status.pinned ? hide : pin}
              {until && pin}
              {!status.pinned && (
                <Action title="Preview for 10 Seconds" icon={Icon.Stopwatch} onAction={() => run("preview")} />
              )}
              {reload}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="On Layer Change">
        <List.Item
          title="Auto-Show"
          icon={{ source: Icon.Layers, tintColor: Color.Blue }}
          accessories={[
            {
              tag: {
                value: status.autoShow ? "On" : "Off",
                color: status.autoShow ? Color.Green : Color.SecondaryText,
              },
            },
          ]}
          actions={
            <ActionPanel>
              {auto}
              {duration}
              {reload}
            </ActionPanel>
          }
        />
        <List.Item
          title="Auto-Show Duration"
          icon={{ source: Icon.Clock, tintColor: Color.Blue }}
          accessories={[{ text: seconds === 1 ? "1 second" : `${seconds} seconds` }, { icon: Icon.ChevronRight }]}
          actions={
            <ActionPanel>
              {duration}
              {auto}
              {reload}
            </ActionPanel>
          }
        />
      </List.Section>
      {(!status.pinned || until) && (
        <List.Section title={until ? "Restart Preview" : "One-Time Preview"}>
          {previews.map((s) => (
            <List.Item
              key={s}
              title={s === 60 ? "1 Minute" : `${s} Seconds`}
              icon={{ source: Icon.Stopwatch, tintColor: Color.Orange }}
              accessories={s === 10 ? [{ text: "Default" }] : []}
              actions={
                <ActionPanel>
                  <Action title="Start Preview" icon={Icon.Stopwatch} onAction={() => run("preview", String(s))} />
                  {pin}
                  {reload}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
