import { Cache, Color, Icon, Image, List } from "@raycast/api";
import { useState } from "react";
import { childNotes, today, MarkdownTask, whenOf } from "../../api/tasks.service";
import {
  deadlineColor,
  displayTitle,
  priorityItems,
  shortDate,
  statusIcons,
  waitingIcon,
  doingIcon,
  areaIcon,
} from "./taskUi";

const statusLabels = { open: "Open", completed: "Completed", cancelled: "Canceled" } as const;

/** Notes as a Markdown list, nesting kept. */
function notesMarkdown(task: MarkdownTask): string {
  const notes = childNotes(task);
  const notesMd = notes.length
    ? notes.map((l) => `${l.match(/^\s*/)?.[0] ?? ""}- ${l.trim()}`).join("\n")
    : "_No notes_";
  return notesMd;
}

interface Field {
  title: string;
  icon?: Image.ImageLike;
  text: string | { value: string; color?: Color };
}

function taskFields(task: MarkdownTask): { dates: Field[]; location: Field[] } {
  const now = today();
  const color = task.due ? deadlineColor(task.due, now) : undefined;
  const start = whenOf(task);
  const waiting = task.status === "open" && task.waiting;
  const dates: Field[] = [
    task.status === "open" && task.doing
      ? { title: "Status", icon: doingIcon, text: "Doing" }
      : waiting
      ? { title: "Status", icon: waitingIcon, text: "Waiting" }
      : { title: "Status", icon: statusIcons[task.status], text: statusLabels[task.status] },
  ];
  if (task.priority) {
    const p = priorityItems[task.priority];
    dates.push({ title: "Priority", icon: p.icon, text: p.title });
  }
  if (start) dates.push({ title: waiting ? "Follow Up" : "When", icon: Icon.Calendar, text: shortDate(start) });
  if (task.due)
    dates.push({
      title: "Deadline",
      icon: color ? { source: Icon.Flag, tintColor: color } : Icon.Flag,
      text: color ? { value: shortDate(task.due), color } : shortDate(task.due),
    });
  if (task.created) dates.push({ title: "Created", icon: Icon.Plus, text: shortDate(task.created) });
  if (task.done) dates.push({ title: "Completed", icon: statusIcons.completed, text: shortDate(task.done) });
  if (task.cancelled) dates.push({ title: "Canceled", icon: statusIcons.cancelled, text: shortDate(task.cancelled) });
  const location: Field[] = [
    ...(task.area ? [{ title: "Area", icon: areaIcon, text: task.area }] : []),
    ...(task.areaNote
      ? []
      : [
          {
            title: task.inProject ? "Project" : "Note",
            icon: task.inProject ? Icon.List : Icon.Document,
            text: task.note,
          },
        ]),
    { title: "File", text: `${task.relativePath}:${task.line + 1}` },
  ];
  return { dates, location };
}

/** Side panel for a task list row: notes on top, dates and project below. */
export function TaskListDetail(props: { task: MarkdownTask }) {
  const { task } = props;
  const { dates, location } = taskFields(task);
  return (
    <List.Item.Detail
      markdown={`### ${displayTitle(task)}\n\n${notesMarkdown(task)}`}
      metadata={
        <List.Item.Detail.Metadata>
          {dates.map((f) => (
            <List.Item.Detail.Metadata.Label key={f.title} {...f} />
          ))}
          <List.Item.Detail.Metadata.Separator />
          {location.map((f) => (
            <List.Item.Detail.Metadata.Label key={f.title} {...f} />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

const cache = new Cache();
const DETAIL_KEY = "tasks-show-detail";

/** Detail panel on/off, remembered across task lists and sessions. */
export function useDetailToggle(): [boolean, () => void] {
  const [showing, setShowing] = useState(() => cache.get(DETAIL_KEY) === "1");
  const toggle = () =>
    setShowing((v) => {
      cache.set(DETAIL_KEY, v ? "0" : "1");
      return !v;
    });
  return [showing, toggle];
}
