// The Timer widget: a card above Root Search with the running timer, counting up. It reads the vault
// itself, as the Timer row does, and a click (its first action) does what selecting that row does: it
// stops the timer, opens Start Timer when none is running, or opens the note of a timer left running on
// an earlier day.
// It's a Stats card with one number, not Raycast's Timer card, whose time is small.
// Stats doesn't count by itself, so the card ticks here.
import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  Widget,
  launchCommand,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import path from "node:path";
import { useEffect, useState } from "react";
import { clockTime, readCard } from "../time-entries/card";
import { withFolds } from "../time-entries/obsidian";
import { refreshTimer, showError, vault } from "../time-entries/raycast";
import { Timer } from "../time-entries/vault";
import { everySecond, watchFolder } from "../time-entries/watch";

export default function TimerWidget() {
  const [v] = useState(vault);
  const [card, setCard] = useState(() => readCard(v));

  const [now, setNow] = useState(Date.now);
  const running = card.kind === "running" || card.kind === "late" ? card : null;

  useEffect(() => (running ? everySecond(() => setNow(Date.now())) : undefined), [running !== null]);

  // Today's note, or null when the vault setting is missing or wrong
  const today = (() => {
    try {
      return v.todayPath();
    } catch {
      return null;
    }
  })();
  const folder = today === null ? null : path.join(v.root, path.dirname(today));

  // While the card shows, a change made in Obsidian reaches it too
  useEffect(() => (folder === null ? undefined : watchFolder(folder, () => setCard(readCard(v)))), [folder]);

  async function stop(timer: Timer) {
    try {
      const summary = await withFolds(v.root, () => v.stop(timer));
      setCard(readCard(v));
      await showHUD(summary);
    } catch (error) {
      setCard(readCard(v));
      await showError(v, error);
    }
    await refreshTimer();
  }

  async function openLate(timer: Timer) {
    await open(v.url(timer.path));
    await showHUD(`${timer.task} has been running since ${timer.start}: type its end time`);
  }

  return (
    <Widget.Stats
      isLoading={false}
      actions={
        <ActionPanel>
          {card.kind === "running" && <Action title="Stop Timer" icon={Icon.Stop} onAction={() => stop(card.timer)} />}
          {card.kind === "late" && (
            <Action title="Open in Obsidian" icon={Icon.Document} onAction={() => openLate(card.timer)} />
          )}
          {card.kind === "error" && card.settings && (
            <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          <Action
            title="Start Timer"
            icon={Icon.Play}
            onAction={() => launchCommand({ name: "start-timer", type: LaunchType.UserInitiated })}
          />
          {today !== null && (
            <Action
              title="Open Daily Note in Obsidian"
              icon={Icon.Document}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => open(v.url(today))}
            />
          )}
        </ActionPanel>
      }
    >
      {running && (
        <Widget.Stats.Item
          title={[running.title, running.subtitle].filter(Boolean).join(" · ")}
          value={clockTime(running.startedAt, now)}
        />
      )}
      <Widget.EmptyState title={running ? "No timer running" : card.title} />
    </Widget.Stats>
  );
}
