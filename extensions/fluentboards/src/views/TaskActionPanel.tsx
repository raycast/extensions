import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { ExtensionPreferences, getBoardPortalUrl } from "../api/client";
import {
  cloneTask,
  deleteTask,
  moveTask,
  moveTaskToNextStage,
  toggleAssignYourself,
  togglePinTask,
  updateTaskProperty,
} from "../api/tasks";
import { Stage, Task } from "../api/types";
import { tr } from "../utils/i18n";
import { ActiveTimer, TimerTarget } from "../utils/timer";
import { AttachmentsView } from "./AttachmentsView";
import { TaskForm } from "./TaskForm";
import {
  TaskAssigneesView,
  TaskDatesForm,
  TaskLabelsView,
} from "./TaskMetaViews";
import {
  CommentsAndActivityView,
  CustomFieldsView,
  SubtasksView,
} from "./TaskProViews";
import {
  EstimatedTimeForm,
  LogTimeForm,
  TimeTracksView,
} from "./TimeTrackingView";

interface TaskActionPanelProps {
  boardId: number;
  boardTitle?: string;
  task: Task;
  stages?: Stage[];
  activeTimer: ActiveTimer | null;
  onToggleTimer: (target: TimerTarget) => Promise<unknown>;
  onDiscardTimer?: () => Promise<unknown>;
  onRevalidate: () => void;
  onToggleDetail?: () => void;
}

export function TaskActionPanel({
  boardId,
  boardTitle,
  task,
  stages,
  activeTimer,
  onToggleTimer,
  onDiscardTimer,
  onRevalidate,
  onToggleDetail,
}: TaskActionPanelProps) {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const isClosed = task.status === "closed";
  const isTimingThis = activeTimer?.taskId === task.id;
  const isTimingOther = Boolean(activeTimer && activeTimer.taskId !== task.id);

  async function runAction(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      await showToast({ style: Toast.Style.Success, title: label });
      onRevalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr(`${label} failed`, `${label} 失败`),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleDelete() {
    if (
      await confirmAlert({
        title: tr(
          `Delete task "${task.title}"?`,
          `删除任务「${task.title}」？`,
        ),
        primaryAction: {
          title: tr("Delete", "删除"),
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      await runAction(tr("Task deleted", "已删除任务"), () =>
        deleteTask(boardId, task.id),
      );
    }
  }

  const timerTitle = isTimingThis
    ? tr("Stop Timer & Log Time", "停止计时并记录工时")
    : isTimingOther
      ? tr("Switch Timer to This Task", "切换计时到此任务（结算原任务）")
      : prefs.tideIntegration
        ? tr("Start Timer & Tide Focus", "开始计时并启动潮汐")
        : tr("Start Timer", "开始计时");

  const timerIcon = isTimingThis
    ? { source: Icon.Stop, tintColor: Color.Red }
    : { source: Icon.Play, tintColor: Color.Green };

  return (
    <ActionPanel>
      <ActionPanel.Section title={tr("Time Tracking", "工时计时")}>
        <Action
          title={timerTitle}
          icon={timerIcon}
          onAction={() =>
            onToggleTimer({
              taskId: task.id,
              boardId,
              taskTitle: task.title,
              boardTitle: boardTitle ?? task.board?.title,
            })
          }
        />
        <Action.Push
          title={tr("Log Time Manually", "手动记录工时")}
          icon={Icon.Clock}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          target={
            <LogTimeForm
              boardId={boardId}
              task={task}
              onSuccess={onRevalidate}
            />
          }
        />
        <Action.Push
          title={tr("Time History & Estimate (Pro)", "工时历史与预估 (Pro)")}
          icon={Icon.Stopwatch}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
          target={<TimeTracksView boardId={boardId} task={task} />}
        />
        <Action.Push
          title={tr("Set Estimated Time", "设置预估工时")}
          icon={Icon.Gauge}
          target={
            <EstimatedTimeForm
              boardId={boardId}
              task={task}
              onSuccess={onRevalidate}
            />
          }
        />
        {activeTimer && onDiscardTimer && (
          <Action
            title={tr("Discard Active Timer", "丢弃当前计时（不提交）")}
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            onAction={() => onDiscardTimer()}
          />
        )}
      </ActionPanel.Section>

      <ActionPanel.Section title={tr("Task Actions", "任务操作")}>
        <Action
          title={
            isClosed
              ? tr("Reopen Task", "重新打开任务")
              : tr("Mark as Completed", "标记为已完成")
          }
          icon={isClosed ? Icon.Circle : Icon.CheckCircle}
          shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
          onAction={() =>
            runAction(
              isClosed
                ? tr("Task reopened", "任务已重新打开")
                : tr("Task completed", "任务已完成"),
              () =>
                updateTaskProperty(boardId, task.id, {
                  status: isClosed ? "open" : "closed",
                }),
            )
          }
        />
        <Action
          title={tr("Move to Next Stage", "移到下一阶段")}
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd", "shift"], key: "arrowRight" }}
          onAction={() =>
            runAction(tr("Moved to next stage", "已移到下一阶段"), () =>
              moveTaskToNextStage(boardId, task.id),
            )
          }
        />
        {stages && stages.length > 0 && (
          <ActionPanel.Submenu
            title={tr("Move to Stage", "移动到指定阶段")}
            icon={Icon.List}
          >
            {stages.map((s) => (
              <Action
                key={s.id}
                title={s.title}
                onAction={() =>
                  runAction(
                    tr(`Moved to ${s.title}`, `已移动到「${s.title}」`),
                    () => moveTask(boardId, task.id, s.id),
                  )
                }
              />
            ))}
          </ActionPanel.Submenu>
        )}
        <Action.Push
          title={tr("Edit Task", "编辑任务")}
          icon={Icon.Pencil}
          shortcut={{ modifiers: ["cmd"], key: "e" }}
          target={
            <TaskForm
              defaultBoardId={boardId}
              task={task}
              onSuccess={onRevalidate}
            />
          }
        />
        <Action.Push
          title={tr("Set Dates & Reminder", "设置开始 / 截止日期")}
          icon={Icon.Calendar}
          shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          target={
            <TaskDatesForm
              boardId={boardId}
              task={task}
              onSuccess={onRevalidate}
            />
          }
        />
        <Action
          title={tr("Toggle Assign Yourself", "指派给自己 / 取消指派")}
          icon={Icon.Person}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          onAction={() =>
            runAction(tr("Updated assignment", "已切换自己的指派状态"), () =>
              toggleAssignYourself(boardId, task.id, true),
            )
          }
        />
        <Action.Push
          title={tr("Manage Labels", "管理标签")}
          icon={Icon.Tag}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          target={
            <TaskLabelsView
              boardId={boardId}
              task={task}
              onChanged={onRevalidate}
            />
          }
        />
        <Action.Push
          title={tr("Manage Assignees", "管理负责人")}
          icon={Icon.TwoPeople}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          target={
            <TaskAssigneesView
              boardId={boardId}
              task={task}
              onChanged={onRevalidate}
            />
          }
        />
      </ActionPanel.Section>

      <ActionPanel.Section title={tr("Pro & Collaboration", "Pro & 协作")}>
        <Action.Push
          title={tr("Subtasks & Groups (Pro)", "子任务 (Pro)")}
          icon={Icon.CheckList}
          shortcut={{ modifiers: ["cmd"], key: "s" }}
          target={<SubtasksView boardId={boardId} task={task} />}
        />
        <Action.Push
          title={tr("Comments & Activity", "评论与动态")}
          icon={Icon.Bubble}
          shortcut={{ modifiers: ["cmd"], key: "m" }}
          target={<CommentsAndActivityView boardId={boardId} task={task} />}
        />
        <Action.Push
          title={tr("Custom Fields (Pro)", "自定义字段 (Pro)")}
          icon={Icon.BulletPoints}
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          target={<CustomFieldsView boardId={boardId} task={task} />}
        />
        <Action.Push
          title={tr("Attachments (Pro)", "附件与截图上传 (Pro)")}
          icon={Icon.Paperclip}
          shortcut={{ modifiers: ["cmd"], key: "u" }}
          target={<AttachmentsView boardId={boardId} task={task} />}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title={tr("More", "其他")}>
        <Action.Push
          title={tr("Publish New Task on Board", "在此看板发布新任务")}
          icon={Icon.Plus}
          shortcut={{ modifiers: ["cmd"], key: "n" }}
          target={
            <TaskForm defaultBoardId={boardId} onSuccess={onRevalidate} />
          }
        />
        <Action
          title={tr("Pin / Unpin Task", "置顶 / 取消置顶")}
          icon={Icon.Pin}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() =>
            runAction(tr("Updated pin status", "已更新置顶状态"), () =>
              togglePinTask(boardId, task.id),
            )
          }
        />
        <Action
          title={tr("Clone Task", "克隆任务")}
          icon={Icon.Duplicate}
          onAction={() =>
            runAction(tr("Task cloned", "任务已克隆"), () =>
              cloneTask(boardId, task.id),
            )
          }
        />
        <Action.OpenInBrowser
          title={tr("Open Task in Browser", "在浏览器打开任务")}
          url={getBoardPortalUrl(boardId, task.id)}
          shortcut={{ modifiers: ["cmd"], key: "o" }}
        />
        <Action.CopyToClipboard
          title={tr("Copy Task URL", "复制任务链接")}
          content={getBoardPortalUrl(boardId, task.id)}
        />
        {onToggleDetail && (
          <Action
            title={tr("Toggle Detail View", "切换详情面板")}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={onToggleDetail}
          />
        )}
        <Action
          title={tr("Delete Task", "删除任务")}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["ctrl"], key: "x" }}
          onAction={handleDelete}
        />
        <Action
          title={tr("Refresh", "刷新")}
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ["cmd"], key: "r" }}
          onAction={onRevalidate}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
