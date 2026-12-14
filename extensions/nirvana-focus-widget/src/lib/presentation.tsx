import { Color, Icon, List } from "@raycast/api";
import { label, dateLabel, type Task } from "./model";

export function taskIcon(task: Task) {
  if (task.list === "trash") return { source: Icon.Trash, tintColor: Color.SecondaryText };
  if (task.done) return { source: Icon.CheckCircle, tintColor: Color.Green };
  if (task.type === "project" || task.type === "reference_list")
    return { source: Icon.Folder, tintColor: Color.Blue };
  if (task.type === "reference_item") return { source: Icon.Document, tintColor: Color.SecondaryText };
  if (task.in_focus) return { source: Icon.Star, tintColor: Color.Yellow };
  return {
    source:
      task.list === "waiting" ? Icon.Hourglass : task.list === "scheduled" ? Icon.Calendar : Icon.Circle,
    tintColor: Color.SecondaryText,
  };
}
export function dateAccessory(task: Task, today: string, enabled = true) {
  const value = enabled ? dateLabel(task, today) : "";
  return value
    ? [
        {
          text: {
            value,
            color: value === "Overdue" ? Color.Red : value === "Today" ? Color.Orange : Color.SecondaryText,
          },
          tooltip: task.done ? "Completed" : task.due ? "Due " + task.due : "Start date",
        },
      ]
    : [];
}

function plain(value: string) {
  return value.replace(/[\\`*_{}[\]()<>#+.!|~-]/g, "\\$&");
}

export function TaskDetail({ task, preview }: { task: Task; preview?: boolean }) {
  const note = task.note?.text || (preview && task.note?.present ? "Loading notes…" : "");
  const fields = [
    ["List", task.list ? label(task.list) : task.status && label(task.status)],
    ["Project", task.project?.name],
    ["Area", task.areas.join(", ")],
    ["Tags", [...(task.contexts || []), ...(task.people || [])].join(", ")],
    ["Waiting for", task.waiting_for],
    ["Start", task.start],
    ["Deadline", task.due],
    ["Reminder", task.reminder && new Date(task.reminder).toLocaleString()],
    ["Focus", task.focus_reason && label(task.focus_reason)],
    ["Completed", task.completed_at?.slice(0, 10)],
  ];
  return (
    <List.Item.Detail
      markdown={`### ${plain(task.name)}\n\n${note ? plain(note) : ""}`}
      metadata={
        <List.Item.Detail.Metadata>
          {fields.map(([key, value]) =>
            value && key ? <List.Item.Detail.Metadata.Label key={key} title={key} text={value} /> : null,
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
