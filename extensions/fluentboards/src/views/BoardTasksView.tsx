import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getBoard } from "../api/boards";
import { getBoardPortalUrl } from "../api/client";
import { listBoardTasks } from "../api/tasks";
import { Board, Task } from "../api/types";
import { formatElapsed, stripHtml } from "../utils/format";
import { tr } from "../utils/i18n";
import { useActiveTimer } from "../utils/timer";
import { TaskActionPanel } from "./TaskActionPanel";
import { TaskForm } from "./TaskForm";

export function priorityColor(priority?: string): Color {
  switch (priority) {
    case "urgent":
      return Color.Red;
    case "high":
      return Color.Orange;
    case "medium":
      return Color.Yellow;
    default:
      return Color.SecondaryText;
  }
}

export function BoardTasksView({ board }: { board: Board }) {
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [showDetail, setShowDetail] = useState<boolean>(true);
  const {
    activeTimer,
    elapsedMs,
    handleToggleTimer,
    handleStopTimer,
    handleDiscardTimer,
  } = useActiveTimer();

  const { data: boardData } = useCachedPromise(
    async (id: number) => getBoard(id),
    [board.id],
  );
  const {
    data: tasks = [],
    isLoading,
    revalidate,
  } = useCachedPromise(async (id: number) => listBoardTasks(id), [board.id]);

  const stages =
    boardData?.stages ?? boardData?.board?.stages ?? board.stages ?? [];

  const filteredTasks =
    stageFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.stage_id) === stageFilter);

  const renderTaskItem = (task: Task) => {
    const currentStage = stages.find(
      (s) => String(s.id) === String(task.stage_id),
    );
    const isClosed = task.status === "closed";
    const isTiming = activeTimer?.taskId === task.id;
    const elapsedText = isTiming ? formatElapsed(elapsedMs) : undefined;

    return (
      <List.Item
        key={task.id}
        title={task.title}
        subtitle={
          isTiming
            ? tr(`● Running ${elapsedText}`, `● 计时中 ${elapsedText}`)
            : !showDetail && currentStage
              ? currentStage.title
              : undefined
        }
        icon={
          isTiming
            ? { source: Icon.Stopwatch, tintColor: Color.Red }
            : {
                source: isClosed ? Icon.CheckCircle : Icon.Circle,
                tintColor: isClosed
                  ? Color.Green
                  : priorityColor(task.priority),
              }
        }
        accessories={
          showDetail
            ? isTiming
              ? [{ tag: { value: `⏱ ${elapsedText}`, color: Color.Red } }]
              : undefined
            : [
                ...(isTiming
                  ? [{ tag: { value: `⏱ ${elapsedText}`, color: Color.Red } }]
                  : []),
                ...(currentStage ? [{ tag: currentStage.title }] : []),
                ...(task.due_at ? [{ text: task.due_at.slice(0, 10) }] : []),
              ]
        }
        detail={
          <List.Item.Detail
            markdown={`## ${isTiming ? `🔴 [${tr("Running", "计时中")} ${elapsedText}] ` : ""}${task.title}\n\n${stripHtml(task.description) || tr("*No description*", "*无描述*")}`}
            metadata={
              <List.Item.Detail.Metadata>
                {isTiming && (
                  <List.Item.Detail.Metadata.TagList
                    title={tr("Timer", "计时状态")}
                  >
                    <List.Item.Detail.Metadata.TagList.Item
                      text={tr(
                        `Running ${elapsedText} (Enter to stop & log)`,
                        `进行中 ${elapsedText}（按 Enter 停止并记录）`,
                      )}
                      color={Color.Red}
                    />
                  </List.Item.Detail.Metadata.TagList>
                )}
                <List.Item.Detail.Metadata.Label
                  title={tr("Stage", "阶段")}
                  text={currentStage?.title ?? "-"}
                />
                <List.Item.Detail.Metadata.Label
                  title={tr("Status", "状态")}
                  text={
                    isClosed ? tr("Completed", "已完成") : tr("Open", "进行中")
                  }
                />
                <List.Item.Detail.Metadata.Label
                  title={tr("Priority", "优先级")}
                  text={task.priority || tr("None", "无")}
                />
                <List.Item.Detail.Metadata.Label
                  title={tr("Start Date", "开始日期")}
                  text={task.started_at || tr("Not set", "未设置")}
                />
                <List.Item.Detail.Metadata.Label
                  title={tr("Due Date", "截止日期")}
                  text={task.due_at || tr("Not set", "未设置")}
                />
                {task.assignees && task.assignees.length > 0 && (
                  <List.Item.Detail.Metadata.Label
                    title={tr("Assignees", "负责人")}
                    text={task.assignees.map((u) => u.display_name).join(", ")}
                  />
                )}
                {task.labels && task.labels.length > 0 && (
                  <List.Item.Detail.Metadata.TagList
                    title={tr("Labels", "标签")}
                  >
                    {task.labels.map((l) => (
                      <List.Item.Detail.Metadata.TagList.Item
                        key={l.id}
                        text={l.title}
                        color={l.bg_color || Color.Blue}
                      />
                    ))}
                  </List.Item.Detail.Metadata.TagList>
                )}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <TaskActionPanel
            boardId={board.id}
            boardTitle={board.title}
            task={task}
            stages={stages}
            activeTimer={activeTimer}
            onToggleTimer={handleToggleTimer}
            onDiscardTimer={handleDiscardTimer}
            onRevalidate={revalidate}
            onToggleDetail={() => setShowDetail((v) => !v)}
          />
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      navigationTitle={board.title}
      searchBarPlaceholder={tr(
        `Search tasks in "${board.title}" (Enter to start/stop timer)…`,
        `在「${board.title}」中搜索任务（按 Enter 开始/停止计时）…`,
      )}
      searchBarAccessory={
        <List.Dropdown
          tooltip={tr("Filter by Stage", "按阶段筛选")}
          value={stageFilter}
          onChange={setStageFilter}
        >
          <List.Dropdown.Item
            title={tr("All Stages", "全部阶段")}
            value="all"
          />
          {stages.map((s) => (
            <List.Dropdown.Item
              key={s.id}
              title={s.title}
              value={String(s.id)}
            />
          ))}
        </List.Dropdown>
      }
    >
      {activeTimer && (
        <List.Section title={tr("Active Timer", "当前正在计时")}>
          <List.Item
            key={`active-banner-${activeTimer.taskId}`}
            title={activeTimer.taskTitle}
            subtitle={activeTimer.boardTitle}
            icon={{ source: Icon.Stopwatch, tintColor: Color.Red }}
            accessories={[
              {
                tag: {
                  value: `● ${formatElapsed(elapsedMs)}`,
                  color: Color.Red,
                },
              },
            ]}
            detail={
              <List.Item.Detail
                markdown={tr(
                  `## 🔴 Active Timer\n\n**Task**: ${activeTimer.taskTitle}\n\n**Elapsed**: \`${formatElapsed(elapsedMs)}\`\n\nPress **Enter** to stop the timer and log elapsed time.`,
                  `## 🔴 正在计时\n\n**任务**：${activeTimer.taskTitle}\n\n**已用时间**：\`${formatElapsed(elapsedMs)}\`\n\n按 **Enter** 停止计时并追加到工时中。`,
                )}
              />
            }
            actions={
              <ActionPanel>
                <Action
                  title={tr("Stop Timer & Log Time", "停止计时并记录工时")}
                  icon={{ source: Icon.Stop, tintColor: Color.Red }}
                  onAction={async () => {
                    await handleStopTimer();
                    revalidate();
                  }}
                />
                <Action
                  title={tr("Discard Active Timer", "丢弃当前计时")}
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  onAction={handleDiscardTimer}
                />
                <Action.OpenInBrowser
                  title={tr("Open Task in Browser", "在浏览器打开任务")}
                  url={getBoardPortalUrl(
                    activeTimer.boardId,
                    activeTimer.taskId,
                  )}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {filteredTasks.length === 0 && !isLoading ? (
        <List.EmptyView
          title={tr("No tasks in this stage", "该筛选条件下暂无任务")}
          description={tr(
            "Press ⌘N to publish a new task on this board",
            "按 ⌘N 在此看板新建任务",
          )}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Publish New Task", "发布新任务")}
                icon={Icon.Plus}
                target={
                  <TaskForm defaultBoardId={board.id} onSuccess={revalidate} />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={tr(
            `Tasks (${filteredTasks.length})`,
            `任务 (${filteredTasks.length})`,
          )}
        >
          {filteredTasks.map(renderTaskItem)}
        </List.Section>
      )}
    </List>
  );
}
