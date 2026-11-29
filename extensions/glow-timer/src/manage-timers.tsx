import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  cancelAllTimers,
  cancelTimer,
  describeDuration,
  dismissGlow,
  formatDuration,
  listTimers,
  parseDuration,
  previewGlow,
  restartTimer,
  RimTimer,
  startTimer,
  timerState,
} from "./lib/timers";

const PRESETS = [5, 10, 15, 25, 45, 60];

export default function Command() {
  const [timers, setTimers] = useState<RimTimer[]>(() => listTimers());
  const [now, setNow] = useState(Date.now());
  const [search, setSearch] = useState("");

  const refresh = () => setTimers(listTimers());

  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      setTimers(listTimers());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  async function preview() {
    try {
      await previewGlow();
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Glow failed", message: String(e) });
    }
  }

  async function start(ms: number, label = "") {
    try {
      startTimer(ms, label);
      refresh();
      setSearch("");
      await showToast({ style: Toast.Style.Success, title: `Started ${describeDuration(ms)} timer` });
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't start timer", message: String(e) });
    }
  }

  // Typing "20m focus" in the search bar offers to start that timer.
  const [durPart, ...labelParts] = search.trim().split(/\s+/);
  const typedMs = durPart ? parseDuration(durPart) : null;
  const typedLabel = labelParts.join(" ");

  const globalActions = (
    <>
      <Action
        title="Preview Glow"
        icon={Icon.Eye}
        shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
        onAction={preview}
      />
      <Action
        title="Dismiss Glow"
        icon={Icon.EyeDisabled}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
        onAction={dismissGlow}
      />
    </>
  );

  return (
    <List
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Type a duration to start, e.g. 20m deep work"
      filtering={false}
    >
      {typedMs ? (
        <List.Section title="Start">
          <List.Item
            icon={{ source: Icon.Play, tintColor: Color.Green }}
            title={`Start ${describeDuration(typedMs)} timer`}
            subtitle={typedLabel || undefined}
            actions={
              <ActionPanel>
                <Action title="Start Timer" icon={Icon.Play} onAction={() => start(typedMs, typedLabel)} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      <List.Section title="Running" subtitle={timers.length ? String(timers.length) : undefined}>
        {timers.map((t) => {
          const state = timerState(t, now);
          const ringing = state === "ringing";
          return (
            <List.Item
              key={t.id}
              icon={ringing ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Clock}
              title={t.label}
              subtitle={ringing ? "Time’s up" : formatDuration(t.endsAt - now)}
              accessories={[
                { text: `of ${describeDuration(t.durationMs)}` },
                {
                  tag: new Date(t.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
                  tooltip: "Rings at",
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={ringing ? "Dismiss" : "Cancel Timer"}
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    onAction={() => {
                      cancelTimer(t.id);
                      refresh();
                    }}
                  />
                  <Action
                    title="Restart"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={async () => {
                      try {
                        restartTimer(t);
                        refresh();
                        await showToast({ style: Toast.Style.Success, title: `Restarted ${t.label}` });
                      } catch (e) {
                        await showToast({ style: Toast.Style.Failure, title: "Couldn't restart", message: String(e) });
                      }
                    }}
                  />
                  <Action
                    title="Cancel All Timers"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                    onAction={() => {
                      cancelAllTimers();
                      refresh();
                    }}
                  />
                  {globalActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      <List.Section title="Quick Start">
        {PRESETS.map((min) => (
          <List.Item
            key={min}
            icon={Icon.Stopwatch}
            title={`${min} minutes`}
            actions={
              <ActionPanel>
                <Action title="Start Timer" icon={Icon.Play} onAction={() => start(min * 60_000)} />
                {globalActions}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
