import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ReactNode, useEffect } from "react";
import { BreakScreenEditor } from "./components/BreakScreenEditor";
import { TimeoutForm } from "./components/TimeoutForm";
import { formatDuration, formatRemaining } from "./lib/duration";
import { createTimeout, PRESETS } from "./lib/presets";
import { refreshInBackground } from "./lib/refresh";
import {
  deleteTimeout,
  isPaused,
  pauseAll,
  resetAllTimeouts,
  resetTimeout,
  resumeAll,
  saveTimeout,
  setTimeoutEnabled,
  Snapshot,
  startBreakNow,
  stopActiveBreak,
} from "./lib/scheduler";
import { describePause, describeSchedule, getTimeoutStatus, PAUSE_OPTIONS } from "./lib/status";
import { Timeout } from "./lib/types";
import { useSnapshot } from "./lib/useSnapshot";

const REFRESH_MS = 5_000;

async function run(title: string, action: () => Promise<unknown>, after: () => void) {
  try {
    await action();
    await showToast({ style: Toast.Style.Success, title });
  } catch (error) {
    await showFailureToast(error, { title: "Something went wrong" });
  } finally {
    after();
  }
}

export default function ManageTimeouts() {
  const { snapshot: data, error, isLoading, reload, now } = useSnapshot(REFRESH_MS);

  useEffect(() => {
    // Make sure the background scheduler is running and picks up changes right away.
    refreshInBackground();
  }, []);

  const refresh = () => {
    reload();
    refreshInBackground();
  };

  if (error && !data) {
    // A failed read must not look like an empty list of timeouts.
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load timeouts"
          description={String(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.RotateClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const snapshot: Snapshot = data ?? { timeouts: [], state: { timeouts: {} } };
  const { timeouts, state } = snapshot;
  const paused = isPaused(state, now);
  const activeBreak = state.activeBreak;
  const activeTimeout = activeBreak && timeouts.find((t) => t.id === activeBreak.timeoutId);

  const globalActions = (
    <>
      <ActionPanel.Section>
        <Action.Push
          title="Create Timeout"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<TimeoutForm onSaved={refresh} />}
        />
        <ActionPanel.Submenu title="Add Preset…" icon={Icon.Wand} shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}>
          {PRESETS.map((preset) => (
            <Action.Push
              key={preset.title}
              title={preset.title}
              icon={Icon.Wand}
              target={<TimeoutForm draft={preset.draft} onSaved={refresh} />}
            />
          ))}
        </ActionPanel.Submenu>
      </ActionPanel.Section>
      <ActionPanel.Section>
        {paused ? (
          <Action
            title="Resume All Timeouts"
            icon={Icon.Play}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            onAction={() => run("Timeouts resumed", resumeAll, refresh)}
          />
        ) : (
          <ActionPanel.Submenu
            title="Pause All Timeouts…"
            icon={Icon.Pause}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          >
            {PAUSE_OPTIONS.map((option) => (
              <Action
                key={option.title}
                title={option.title}
                icon={Icon.Pause}
                onAction={() => run("Timeouts paused", () => pauseAll(option.minutes), refresh)}
              />
            ))}
          </ActionPanel.Submenu>
        )}
        <Action
          title="Restart All Countdowns"
          icon={Icon.RotateClockwise}
          onAction={() => run("All countdowns restarted", resetAllTimeouts, refresh)}
        />
        <Action.Push title="Customize Break Screen" icon={Icon.Brush} target={<BreakScreenEditor />} />
      </ActionPanel.Section>
    </>
  );

  const pauseText = describePause(state, now);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search timeouts">
      {(pauseText || activeTimeout) && (
        <List.Section title="Status">
          {activeTimeout && (
            <List.Item
              title={
                activeBreak && activeBreak.startsAt > now
                  ? `${activeTimeout.name} break starts in ${formatRemaining((activeBreak.startsAt - now) / 1000)}`
                  : `${activeTimeout.name} break is running`
              }
              icon={{ source: Icon.Mug, tintColor: Color.Orange }}
              actions={
                <ActionPanel>
                  <Action
                    title="End Break Now"
                    icon={Icon.Stop}
                    onAction={() => run("Break ended", stopActiveBreak, refresh)}
                  />
                  {globalActions}
                </ActionPanel>
              }
            />
          )}
          {pauseText && (
            <List.Item
              title={pauseText}
              icon={{ source: Icon.Pause, tintColor: Color.Yellow }}
              actions={
                <ActionPanel>
                  <Action
                    title="Resume All Timeouts"
                    icon={Icon.Play}
                    onAction={() => run("Timeouts resumed", resumeAll, refresh)}
                  />
                  {globalActions}
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}

      <List.Section title="Timeouts" subtitle={timeouts.length > 0 ? String(timeouts.length) : undefined}>
        {timeouts.map((timeout) => (
          <TimeoutItem
            key={timeout.id}
            timeout={timeout}
            snapshot={snapshot}
            now={now}
            refresh={refresh}
            globalActions={globalActions}
          />
        ))}
      </List.Section>

      {!isLoading && timeouts.length === 0 && (
        <List.EmptyView
          icon={Icon.Clock}
          title="No timeouts yet"
          description="Create a timeout to get regular, fullscreen break reminders. Press ⌘K for presets."
          actions={<ActionPanel>{globalActions}</ActionPanel>}
        />
      )}
    </List>
  );
}

function TimeoutItem(props: {
  timeout: Timeout;
  snapshot: Snapshot;
  now: number;
  refresh: () => void;
  globalActions: ReactNode;
}) {
  const { timeout, snapshot, now, refresh, globalActions } = props;
  const status = getTimeoutStatus(timeout, snapshot.state, now);
  const onBreak = snapshot.state.activeBreak?.timeoutId === timeout.id;

  const accessories: List.Item.Accessory[] = [];
  if (timeout.allowSnooze) {
    accessories.push({ icon: Icon.Alarm, tooltip: `Snooze ${formatDuration(timeout.snoozeSeconds)}` });
  }
  if (timeout.activeDays.length > 0 || timeout.activeFrom || timeout.activeUntil) {
    accessories.push({ icon: Icon.Calendar, tooltip: "Has an active schedule" });
  }
  accessories.push({ text: status.text, icon: status.icon });

  return (
    <List.Item
      title={timeout.name}
      subtitle={describeSchedule(timeout)}
      icon={status.icon}
      keywords={[timeout.message]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Edit Timeout"
              icon={Icon.Pencil}
              target={<TimeoutForm timeout={timeout} onSaved={refresh} />}
            />
            {onBreak ? (
              <Action
                title="End Break Now"
                icon={Icon.Stop}
                onAction={() => run("Break ended", stopActiveBreak, refresh)}
              />
            ) : (
              <Action
                title="Take Break Now"
                icon={Icon.Mug}
                shortcut={{ modifiers: ["cmd"], key: "b" }}
                onAction={() => run("Break started", () => startBreakNow(timeout.id), refresh)}
              />
            )}
            <Action
              title="Restart Countdown"
              icon={Icon.RotateClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => run("Countdown restarted", () => resetTimeout(timeout.id), refresh)}
            />
            <Action
              title={timeout.enabled ? "Disable Timeout" : "Enable Timeout"}
              icon={timeout.enabled ? Icon.XMarkCircle : Icon.CheckCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
              onAction={() =>
                run(
                  timeout.enabled ? "Timeout disabled" : "Timeout enabled",
                  () => setTimeoutEnabled(timeout.id, !timeout.enabled),
                  refresh,
                )
              }
            />
            <Action
              title="Duplicate Timeout"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Duplicate}
              onAction={() =>
                run(
                  "Timeout duplicated",
                  () => saveTimeout(createTimeout({ ...timeout, name: `${timeout.name} Copy` })),
                  refresh,
                )
              }
            />
            <Action
              title="Delete Timeout"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={async () => {
                const confirmed = await confirmAlert({
                  title: `Delete "${timeout.name}"?`,
                  icon: Icon.Trash,
                  primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                });
                if (confirmed) await run("Timeout deleted", () => deleteTimeout(timeout.id), refresh);
              }}
            />
          </ActionPanel.Section>
          {globalActions}
        </ActionPanel>
      }
    />
  );
}
