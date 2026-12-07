import { Detail, Icon } from "@raycast/api";
import type { ReactElement } from "react";
import { dueLabel, type TaskRow } from "../tasks";
import { priorityIcon, priorityNames } from "./task-style";

// Render task text literally. Notes may contain remote images or Markdown commands.
function literal(text: string) {
  return text.replace(/[\\`*_{}[\]()#+.!|<>~-]/g, "\\$&");
}

export function TaskDetail({
  row,
  actions,
}: {
  row: TaskRow;
  actions: ReactElement;
}) {
  const { task, title, projectName, priority, due } = row;
  const notes = task.description?.startsWith("enc:")
    ? "Encrypted notes"
    : task.description?.trim();
  return (
    <Detail
      navigationTitle="Task Details"
      markdown={["# " + literal(title), notes ? literal(notes) : ""]
        .filter(Boolean)
        .join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Project"
            text={projectName}
            icon={{
              source: task.project_id ? Icon.Folder : Icon.Tray,
              tintColor: row.projectColor,
            }}
          />
          <Detail.Metadata.Label
            title="Priority"
            text={`P${priority} · ${priorityNames[priority - 1] ?? "Normal"}`}
            icon={priorityIcon(priority)}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Due"
            text={dueLabel(due) || "No due date"}
            icon={Icon.Calendar}
          />
          {task.deadline && (
            <Detail.Metadata.Label
              title="Deadline"
              text={task.deadline}
              icon={Icon.Flag}
            />
          )}
          {task.start && (
            <Detail.Metadata.Label
              title="Start"
              text={task.start === "someday" ? "Someday" : task.start}
              icon={Icon.Sunrise}
            />
          )}
          {task.recurrence && (
            <Detail.Metadata.Label
              title="Repeats"
              text={task.recurrence}
              icon={Icon.ArrowClockwise}
            />
          )}
        </Detail.Metadata>
      }
      actions={actions}
    />
  );
}
