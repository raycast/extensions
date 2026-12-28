import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { ReactNode } from "react";
import { formatDayKey, formatTime } from "./dates";
import { getTomorrow } from "./deadlines";
import { getDetailMarkdown } from "./details";
import { moveShortcut, postponeShortcut, setDeadlineShortcut } from "./shortcuts";
import { getWebUrl } from "./urls";

export default function TodayTaskItem(props: {
  detailAction: ReactNode;
  isShared: boolean;
  isShowingDetail: boolean;
  onEdit: () => void;
  onMove: (taskList: TaskList) => void;
  onRemove: () => void;
  onSetDeadline: (deadline: Date | null) => void;
  onToggle: () => void;
  otherTaskLists: TaskList[];
  overdue: boolean;
  sharedActions: ReactNode;
  task: Task;
  taskList?: TaskList;
}) {
  const { isShared, overdue, task, taskList } = props;
  const completed = !!task.completedAt;
  const deadlineText = overdue ? formatDayKey(task.deadline) : task.deadlineTime && formatTime(task.deadlineTime);

  return (
    <List.Item
      accessories={[
        ...(isShared && !props.isShowingDetail ? [{ icon: Icon.TwoPeople, tag: "Shared" }] : []),
        ...(taskList && !props.isShowingDetail ? [{ tag: taskList.name.toLocaleUpperCase() }] : []),
        ...(deadlineText
          ? [{ icon: Icon.Calendar, text: { color: overdue ? Color.Red : undefined, value: deadlineText } }]
          : []),
      ]}
      actions={
        <ActionPanel>
          <Action
            icon={completed ? Icon.Circle : Icon.CheckCircle}
            onAction={props.onToggle}
            title={completed ? "Reopen Task" : "Complete Task"}
          />
          <Action
            icon={Icon.Pencil}
            onAction={props.onEdit}
            shortcut={Keyboard.Shortcut.Common.Edit}
            title="Edit Task"
          />
          <ActionPanel.Section>
            <Action
              icon={Icon.ArrowRight}
              onAction={() => props.onSetDeadline(getTomorrow())}
              shortcut={postponeShortcut}
              title="Postpone to Tomorrow"
            />
            <Action.PickDate onChange={props.onSetDeadline} shortcut={setDeadlineShortcut} title="Set Deadline…" />
            {!isShared && props.otherTaskLists.length > 0 && (
              <ActionPanel.Submenu icon={Icon.Tray} shortcut={moveShortcut} title="Move to List…">
                {props.otherTaskLists.map((otherTaskList) => (
                  <Action
                    key={otherTaskList.id}
                    onAction={() => props.onMove(otherTaskList)}
                    title={otherTaskList.name.toLocaleUpperCase()}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            {props.detailAction}
            {taskList && (
              <Action.OpenInBrowser
                icon={Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.Open}
                title="Open Task List"
                url={getWebUrl(`/tasks/${taskList.slug}`)}
              />
            )}
            {!isShared && (
              <Action
                icon={Icon.Trash}
                onAction={props.onRemove}
                shortcut={Keyboard.Shortcut.Common.Remove}
                style={Action.Style.Destructive}
                title="Delete Task"
              />
            )}
          </ActionPanel.Section>
          {props.sharedActions}
        </ActionPanel>
      }
      detail={
        <List.Item.Detail
          markdown={getDetailMarkdown(task)}
          metadata={
            <List.Item.Detail.Metadata>
              {taskList && <List.Item.Detail.Metadata.Label text={taskList.name.toLocaleUpperCase()} title="List" />}
              {isShared && (
                <List.Item.Detail.Metadata.Label icon={Icon.TwoPeople} text="Shared with you" title="Owner" />
              )}
              <List.Item.Detail.Metadata.Label
                text={{
                  color: overdue ? Color.Red : undefined,
                  value: [formatDayKey(task.deadline), task.deadlineTime && formatTime(task.deadlineTime)]
                    .filter(Boolean)
                    .join(", "),
                }}
                title="Deadline"
              />
            </List.Item.Detail.Metadata>
          }
        />
      }
      icon={completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
      title={task.name.toLocaleUpperCase()}
    />
  );
}
