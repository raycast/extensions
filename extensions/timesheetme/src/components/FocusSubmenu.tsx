import { Action, ActionPanel, Icon, closeMainWindow, popToRoot, showHUD } from "@raycast/api";
import type { DisplayContext } from "../api/types";
import { formatMinutes, minutesUntil } from "../lib/model";
import { showError, tsm } from "../lib/tsm";

export interface FocusChoice {
  title: string;
  minutes: number;
}

/** Same choices as the tray popup: 30 min, 1 h, 2 h, 4 h, until the end of the work day (when still ahead). */
export function focusChoices(context?: DisplayContext): FocusChoice[] {
  const choices: FocusChoice[] = [
    { title: "30 Minutes", minutes: 30 },
    { title: "1 Hour", minutes: 60 },
    { title: "2 Hours", minutes: 120 },
    { title: "4 Hours", minutes: 240 },
  ];
  const untilEnd = minutesUntil(context?.work_day_end);
  if (untilEnd)
    choices.push({ title: `Until ${context?.work_day_end} (${formatMinutes(untilEnd)})`, minutes: untilEnd });
  return choices;
}

export async function startFocus(project: { id: string; name: string }, minutes: number, onDone?: () => void) {
  try {
    await tsm().startFocus(project.id, minutes);
    await showHUD(`Focus on ${project.name} for ${formatMinutes(minutes)}`);
    onDone?.();
    await popToRoot({ clearSearchBar: true });
    await closeMainWindow();
  } catch (error) {
    await showError(error, "Could not start focus");
  }
}

/** "Start Focus" submenu: every capture goes to this project for the chosen time, without AI detection. */
export function FocusSubmenu({
  project,
  context,
  onDone,
}: {
  project: { id: string; name: string };
  context?: DisplayContext;
  onDone?: () => void;
}) {
  return (
    <ActionPanel.Submenu title="Start Focus" icon={Icon.Center} shortcut={{ modifiers: ["cmd"], key: "f" }}>
      {focusChoices(context).map((choice) => (
        <Action key={choice.title} title={choice.title} onAction={() => startFocus(project, choice.minutes, onDone)} />
      ))}
    </ActionPanel.Submenu>
  );
}
