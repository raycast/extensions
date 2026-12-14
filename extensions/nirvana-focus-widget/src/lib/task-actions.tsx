import { Action, ActionPanel, Icon } from "@raycast/api";
import { dateString, label, type Task } from "./model";
import type { TaskChanges } from "./nirvana";

type Props = {
  task: Task;
  allowDates?: boolean;
  update: (task: Task, changes: TaskChanges, message: string) => Promise<void>;
};

export function canUpdateTask(task: Task) {
  return task.type === "task" && task.list !== "recurring";
}

export function TaskActions({ task, update, allowDates }: Props) {
  if (!canUpdateTask(task)) return null;
  if (task.done)
    return (
      <Action
        title="Reopen Task"
        icon={Icon.ArrowCounterClockwise}
        onAction={() => update(task, { completed: false }, "Task Reopened")}
      />
    );
  const canToggleFocus = !task.in_focus || task.focus_reason === "starred";
  const destinations = (["next", "later", "someday"] as const).filter((list) => list !== task.list);
  return (
    <>
      <Action
        title="Mark as Completed"
        icon={Icon.Checkmark}
        onAction={() => update(task, { completed: true }, "Task Completed")}
      />
      {canToggleFocus && (
        <Action
          title={task.in_focus ? "Remove From Focus" : "Add to Focus"}
          shortcut={{ modifiers: ["cmd"], key: "s" }}
          icon={Icon.Star}
          onAction={() =>
            update(task, { starred: !task.in_focus }, task.in_focus ? "Removed From Focus" : "Added to Focus")
          }
        />
      )}
      {allowDates && (
        <ActionPanel.Submenu title="Dates" icon={Icon.Calendar} shortcut={{ modifiers: ["cmd"], key: "d" }}>
          <Action.PickDate
            title="Schedule Start"
            icon={Icon.Calendar}
            type={Action.PickDate.Type.Date}
            min={new Date()}
            onChange={(date) => {
              if (date)
                void update(
                  task,
                  { state: "scheduled", startdate: dateString(date), starred: false },
                  "Task Scheduled",
                );
            }}
          />
          <Action.PickDate
            title="Set Deadline"
            icon={Icon.Calendar}
            type={Action.PickDate.Type.Date}
            onChange={(date) => {
              if (date) void update(task, { duedate: dateString(date) }, "Deadline Updated");
            }}
          />
          {task.due && (
            <Action
              title="Clear Deadline"
              icon={Icon.XMarkCircle}
              onAction={() => update(task, { duedate: "" }, "Deadline Cleared")}
            />
          )}
          <Action.PickDate
            title="Set Reminder"
            icon={Icon.Alarm}
            min={new Date()}
            onChange={(date) => {
              if (date) void update(task, { reminder: date.toISOString() }, "Reminder Set");
            }}
          />
          {task.reminder && (
            <Action
              title="Clear Reminder"
              icon={Icon.XMarkCircle}
              onAction={() => update(task, { reminder: "" }, "Reminder Cleared")}
            />
          )}
        </ActionPanel.Submenu>
      )}
      <ActionPanel.Submenu
        title="Move Task"
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        icon={Icon.Folder}
      >
        {destinations.map((list) => (
          <Action
            key={list}
            title={label(list)}
            onAction={() => update(task, { state: list }, `Moved to ${label(list)}`)}
          />
        ))}
      </ActionPanel.Submenu>
    </>
  );
}
