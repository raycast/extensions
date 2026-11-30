import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import {
  formatHumanDuration,
  formatTimerEndTime,
  formatTimerName,
  getActiveTimers,
  removeExpiredTimers,
  removeTimer,
  stopAllTimers,
  type ActiveTimer,
} from "./timer";

function remainingLabel(timer: ActiveTimer, now: number): string {
  const remaining = timer.endAt - now;
  if (remaining <= 0) {
    return "Finished";
  }
  return `${formatHumanDuration(remaining)} left`;
}

async function loadTimers(): Promise<ActiveTimer[]> {
  await removeExpiredTimers();
  return (await getActiveTimers()).slice().sort((left, right) => left.endAt - right.endAt);
}

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(loadTimers, [], {
    failureToastOptions: { title: "Could not load timers" },
  });
  const timers = data ?? [];
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
      revalidate();
    }, 1000);
    return () => clearInterval(interval);
  }, [revalidate]);

  async function stop(timer: ActiveTimer) {
    try {
      const stopped = await removeTimer(timer.id);
      revalidate();
      if (!stopped) {
        await showFailureToast(new Error("It may have finished or been stopped already."), {
          title: "Timer was already gone",
        });
        return;
      }
      await showToast({
        style: Toast.Style.Success,
        title: `Stopped ${formatTimerName(stopped)}`,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not stop the timer" });
    }
  }

  async function stopAll() {
    if (timers.length === 0) {
      return;
    }
    const confirmed = await confirmAlert({
      title: "Stop all timers?",
      message: `${timers.length} running ${timers.length === 1 ? "timer" : "timers"} will be canceled.`,
      primaryAction: { title: "Stop All", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      const count = await stopAllTimers();
      revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: count === 1 ? "Stopped 1 timer" : `Stopped ${count} timers`,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not stop the timers" });
    }
  }

  return (
    <List isLoading={isLoading && data === undefined} searchBarPlaceholder="Search running timers">
      <List.EmptyView
        icon={Icon.Clock}
        title="No timers running"
        description="Start a timer, then come back here to stop it."
      />
      {timers.map((timer) => {
        const remaining = timer.endAt - now;
        const title = formatTimerName(timer);
        const subtitle = timer.name && timer.input !== timer.name ? timer.input : undefined;
        return (
          <List.Item
            key={timer.id}
            icon={remaining <= 0 ? Icon.CheckCircle : Icon.Clock}
            title={title}
            subtitle={subtitle}
            accessories={[
              {
                tag: {
                  value: remainingLabel(timer, now),
                  color: remaining <= 60_000 ? Color.Orange : Color.SecondaryText,
                },
              },
              { text: `ends ${formatTimerEndTime(timer.endAt)}` },
            ]}
            actions={
              <ActionPanel>
                <Action title="Stop Timer" icon={Icon.Stop} onAction={() => stop(timer)} />
                <Action
                  title="Stop All Timers"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.RemoveAll}
                  onAction={stopAll}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
