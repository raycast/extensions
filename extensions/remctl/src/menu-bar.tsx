import {
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { dayDiff, dueLabel, isDueByToday, shownDate } from "./lib/dates";
import { reminderIcon } from "./lib/format";
import { remctl } from "./lib/remctl";
import { mutate, useSnapshot } from "./lib/store";
import { INSTALL_URL, setupProblemFrom } from "./lib/setup";
import type { Reminder } from "./lib/types";

const shorten = (text: string, max = 28) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Today's reminders in the menu bar. Click completes; ⌥-click opens Reminders. */
export default function Command() {
  const { snapshot, isLoading, error } = useSnapshot();
  const style = getPreferenceValues<Preferences.MenuBar>().menuBarStyle ?? "count";
  const lists = new Map((snapshot?.lists ?? []).map((list) => [list.id, list]));
  const due = (snapshot?.items ?? [])
    .filter((item) => !item.completed && isDueByToday(item))
    .sort((a, b) => (shownDate(a)?.getTime() ?? 0) - (shownDate(b)?.getTime() ?? 0));
  const overdue = due.filter((item) => dayDiff(shownDate(item)!) < 0);
  const today = due.filter((item) => dayDiff(shownDate(item)!) === 0);
  const flagged = (snapshot?.items ?? [])
    .filter((item) => !item.completed && item.flagged && !due.includes(item))
    .slice(0, 6);

  const title =
    style === "count"
      ? due.length
        ? String(due.length)
        : undefined
      : style === "next" && due[0]
        ? shorten(due[0].title)
        : undefined;

  const item = (reminder: Reminder) => (
    <MenuBarExtra.Item
      key={reminder.id}
      icon={reminderIcon(reminder, reminder.listId !== undefined ? lists.get(reminder.listId) : undefined)}
      title={shorten(reminder.title, 48)}
      subtitle={dueLabel(reminder)}
      tooltip={[reminder.list, reminder.notes].filter(Boolean).join(" — ")}
      onAction={() => complete(reminder)}
      alternate={
        <MenuBarExtra.Item
          icon={Icon.ArrowNe}
          title={`Open “${shorten(reminder.title, 40)}” in Reminders`}
          onAction={() => open(reminder.deepLink)}
        />
      }
    />
  );

  const problem = snapshot ? undefined : setupProblemFrom(error);
  if (problem) {
    const install = problem.kind === "install";
    return (
      <MenuBarExtra
        isLoading={isLoading}
        icon={Icon.CheckList}
        tooltip={install ? "RemCTL isn't installed" : "RemCTL isn't ready"}
      >
        <MenuBarExtra.Item
          title={install ? "Install RemCTL…" : "Finish Setting Up RemCTL…"}
          icon={install ? Icon.Download : Icon.Heartbeat}
          onAction={() =>
            install ? open(INSTALL_URL) : launchCommand({ name: "remctl-status", type: LaunchType.UserInitiated })
          }
        />
      </MenuBarExtra>
    );
  }

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: Icon.CheckList, tintColor: overdue.length ? Color.Red : undefined }}
      title={title}
      tooltip={
        due.length
          ? `${due.length} due today${overdue.length ? `, ${overdue.length} overdue` : ""}`
          : "Nothing due today"
      }
    >
      {overdue.length ? <MenuBarExtra.Section title="Overdue">{overdue.map(item)}</MenuBarExtra.Section> : null}
      <MenuBarExtra.Section title={today.length ? "Today" : "Nothing else due today"}>
        {today.map(item)}
      </MenuBarExtra.Section>
      {flagged.length ? <MenuBarExtra.Section title="Flagged">{flagged.map(item)}</MenuBarExtra.Section> : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="New Reminder…"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => launchCommand({ name: "add-reminder", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Show Today in Raycast"
          icon={Icon.Calendar}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open Reminders"
          icon={{ fileIcon: "/System/Applications/Reminders.app" }}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open("/System/Applications/Reminders.app")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

async function complete(reminder: Reminder) {
  try {
    await mutate(
      () => remctl(["done", String(reminder.id)]),
      (item) => (item.id === reminder.id ? { ...item, completed: true } : item),
    );
    await showHUD(`✓ Completed “${reminder.title}”`);
  } catch (error) {
    await showHUD(`✗ ${error instanceof Error ? error.message : String(error)}`);
  }
}
