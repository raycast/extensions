// Start Timer: today's open tasks and events, with any running timer at the top. Enter on a task
// starts its timer, stopping the one that's running today (only one runs at a time); with one left on an
// earlier day, that one's note opens instead. Enter on today's running timer stops it.
import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  closeMainWindow,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useState } from "react";
import { withFolds } from "./time-entries/obsidian";
import { refreshTimer, showError, vault } from "./time-entries/raycast";
import { Task, Timer, VaultError, elapsed } from "./time-entries/vault";

interface State {
  timers: Timer[];
  tasks: Task[];
  error?: VaultError | Error;
}

export default function Command() {
  const [v] = useState(vault);
  const load = (): State => {
    try {
      return { timers: v.timers(), tasks: v.tasks() };
    } catch (error) {
      // Timers from earlier days still show when today's note is missing
      let timers: Timer[] = [];
      try {
        timers = v.timers();
      } catch {
        // the same error, shown below
      }
      return { timers, tasks: [], error: error instanceof Error ? error : new Error(String(error)) };
    }
  };
  const [state] = useState(load);

  async function run(action: () => string) {
    try {
      const summary = await withFolds(v.root, action);
      await refreshTimer();
      await showHUD(summary);
    } catch (error) {
      await showError(v, error);
      await refreshTimer();
    }
  }

  const today = (() => {
    try {
      return v.todayPath();
    } catch {
      return null;
    }
  })();
  const openToday = today ? (
    <Action
      title="Open Daily Note in Obsidian"
      icon={Icon.Document}
      shortcut={Keyboard.Shortcut.Common.Open}
      onAction={() => open(v.url(today))}
    />
  ) : null;
  const settingsError = state.error instanceof VaultError && state.error.kind === "settings";

  return (
    <List searchBarPlaceholder="Start a timer on…">
      {state.timers.length > 0 && (
        <List.Section title="Running">
          {state.timers.map((t) =>
            t.daysAgo === 0 ? (
              <List.Item
                key={`${t.path}:${t.line}`}
                icon={Icon.Stopwatch}
                title={t.task}
                subtitle={`since ${t.start}`}
                accessories={[{ text: elapsed(t.minutes) }]}
                actions={
                  <ActionPanel>
                    <Action title="Stop Timer" icon={Icon.Stop} onAction={() => run(() => v.stop(t))} />
                    {openToday}
                  </ActionPanel>
                }
              />
            ) : (
              <List.Item
                key={`${t.path}:${t.line}`}
                icon={Icon.Warning}
                title={t.task}
                subtitle={`running since ${t.day} ${t.start}`}
                accessories={[{ text: "type its end time in Obsidian" }]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open in Obsidian"
                      icon={Icon.Document}
                      onAction={() => closeMainWindow().then(() => open(v.url(t.path)))}
                    />
                  </ActionPanel>
                }
              />
            ),
          )}
        </List.Section>
      )}
      <List.Section title={state.error ? undefined : "Today"}>
        {state.tasks.map((task) => (
          <List.Item
            key={`${task.line}:${task.label}`}
            icon={Icon.Circle}
            title={task.label}
            actions={
              <ActionPanel>
                <Action title="Start Timer" icon={Icon.Play} onAction={() => run(() => v.start(task))} />
                {openToday}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {state.error && (
        <List.Section title="Today">
          <List.Item
            icon={Icon.Warning}
            title={state.error.message}
            actions={
              <ActionPanel>
                {settingsError ? (
                  <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
                ) : (
                  <Action title="Open Obsidian" icon={Icon.Document} onAction={() => open(v.url(""))} />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.EmptyView
        icon={Icon.CheckCircle}
        title="Nothing open in today's daily note"
        actions={<ActionPanel>{openToday}</ActionPanel>}
      />
    </List>
  );
}
