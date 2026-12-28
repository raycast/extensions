import { Action, ActionPanel, Color, Icon, Keyboard, List, confirmAlert, Alert } from "@raycast/api";
import { Container } from "../api";
import { anytime, appUrl, complete, openTask, schedule, setDeadline, someday, trash, webUrl } from "../actions";
import { addDays, containerPath, dayLabel, isoDay, Row } from "../data";
import EditTask from "./EditTask";

type Props = {
  row: Row;
  containers: Map<string, Container>;
  onChange: () => void;
  /** Hide the date when the section already says it. */
  showDate?: boolean;
  /** Hide the project when the list is that project. */
  showProject?: boolean;
};

const PRIORITY_COLOR = { high: Color.Red, medium: Color.Orange, low: Color.Blue } as const;

export default function TaskItem({ row, containers, onChange, showDate = true, showProject = true }: Props) {
  const { todo } = row;
  const today = isoDay();
  const accessories: List.Item.Accessory[] = [];

  const when = row.occurrenceDate ?? todo.whenDate;
  if (todo.whenTime) accessories.push({ text: todo.whenTime, tooltip: "Starts at" });
  if (showDate && when) accessories.push({ text: dayLabel(when, today), tooltip: "Scheduled" });
  if (todo.recurrenceRule) accessories.push({ icon: Icon.Repeat, tooltip: "Repeats" });
  if (todo.subtasks.length > 0) {
    const done = todo.subtasks.filter((s) => s.done).length;
    accessories.push({ icon: Icon.CheckList, text: `${done}/${todo.subtasks.length}`, tooltip: "Subtasks" });
  }
  for (const tag of todo.tags.slice(0, 3)) accessories.push({ tag: tag });
  if (todo.deadline) {
    const late = todo.deadline <= today;
    accessories.push({
      icon: { source: Icon.Flag, tintColor: late ? Color.Red : Color.SecondaryText },
      text: { value: dayLabel(todo.deadline, today), color: late ? Color.Red : undefined },
      tooltip: "Deadline",
    });
  }

  const icon = todo.priority
    ? { source: Icon.Circle, tintColor: PRIORITY_COLOR[todo.priority] }
    : { source: Icon.Circle, tintColor: Color.SecondaryText };

  return (
    <List.Item
      id={row.key}
      title={todo.title}
      subtitle={showProject ? containerPath(todo.parentId, containers) : undefined}
      icon={{ value: icon, tooltip: todo.priority ? `${capitalise(todo.priority)} priority` : "To-do" }}
      accessories={accessories}
      keywords={[...todo.tags, containerPath(todo.parentId, containers) ?? ""]}
      actions={<TaskActions row={row} onChange={onChange} />}
    />
  );
}

export function TaskActions({ row, onChange }: { row: Row; onChange: () => void }) {
  const today = isoDay();
  return (
    <ActionPanel title={row.todo.title}>
      <ActionPanel.Section>
        <Action title="Open Task" icon={Icon.AppWindow} onAction={() => openTask(row)} />
        <Action title="Complete" icon={Icon.CheckCircle} onAction={() => complete(row, onChange)} />
        <Action.Push
          title="Edit Task"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<EditTask row={row} onSaved={onChange} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <ActionPanel.Submenu title="Schedule" icon={Icon.Calendar} shortcut={Keyboard.Shortcut.Common.Save}>
          <Action title="Today" icon={Icon.Star} onAction={() => schedule(row, today, "Today", onChange)} />
          <Action
            title="Tomorrow"
            icon={Icon.Sunrise}
            onAction={() => schedule(row, addDays(today, 1), "Tomorrow", onChange)}
          />
          <Action
            title="Next Week"
            icon={Icon.Calendar}
            onAction={() => {
              const day = nextMonday(today);
              schedule(row, day, dayLabel(day, today), onChange);
            }}
          />
          <Action.PickDate
            title="Pick a Date…"
            type={Action.PickDate.Type.Date}
            onChange={(date) => {
              if (!date) return;
              const day = isoDay(date);
              schedule(row, day, dayLabel(day, today), onChange);
            }}
          />
          <Action title="Anytime" icon={Icon.Layers} onAction={() => anytime(row, onChange)} />
          <Action title="Someday" icon={Icon.Moon} onAction={() => someday(row, onChange)} />
        </ActionPanel.Submenu>
        <Action.PickDate
          title="Set Deadline…"
          icon={Icon.Flag}
          type={Action.PickDate.Type.Date}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "d" },
            Windows: { modifiers: ["ctrl", "shift"], key: "d" },
          }}
          onChange={(date) => setDeadline(row, date ? isoDay(date) : null, onChange)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in Browser" url={webUrl(row)} shortcut={Keyboard.Shortcut.Common.Open} />
        <Action.CopyToClipboard title="Copy Title" content={row.todo.title} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy Link" content={appUrl(row)} shortcut={Keyboard.Shortcut.Common.CopyName} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Move to Trash"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const sure = await confirmAlert({
              title: "Move to Trash?",
              message: row.todo.recurrenceRule ? "Only this date of the repeating task." : undefined,
              primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
            });
            if (sure) trash(row, onChange);
          }}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function nextMonday(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const weekday = new Date(y, m - 1, d).getDay();
  return addDays(today, (8 - weekday) % 7 || 7);
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
