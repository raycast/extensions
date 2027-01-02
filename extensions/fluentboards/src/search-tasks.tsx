import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getBoardPortalUrl } from "./api/client";
import { searchTasks, SearchTask } from "./api/dashboard";
import { formatElapsed, stripHtml } from "./utils/format";
import { tr } from "./utils/i18n";
import { useActiveTimer } from "./utils/timer";
import { priorityColor } from "./views/BoardTasksView";
import { TaskActionPanel } from "./views/TaskActionPanel";
import { LogTimeForm, TimeTracksView } from "./views/TimeTrackingView";

type SearchFilter = "all" | "open" | "overdue" | "me" | "done";

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("open");
  const [showDetail, setShowDetail] = useState(false);

  const {
    activeTimer,
    elapsedMs,
    handleToggleTimer,
    handleStopTimer,
    handleDiscardTimer,
  } = useActiveTimer();

  const { data, isLoading, revalidate } = useCachedPromise(
    async (q: string, f: SearchFilter) => {
      const opts = {
        q,
        statuses:
          f === "open"
            ? "open"
            : f === "overdue"
              ? "overdue"
              : f === "done"
                ? "done"
                : undefined,
        assignees: f === "me" ? "me" : undefined,
      };
      return searchTasks(opts);
    },
    [searchText, filter],
    { keepPreviousData: true },
  );

  const tasks: SearchTask[] = data?.tasks ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder={tr(
        "Search tasks across boards (supports #ID, Enter to start/stop timer)…",
        "跨看板搜索任务（支持 #ID，按 Enter 开始/停止计时）…",
      )}
      searchBarAccessory={
        <List.Dropdown
          tooltip={tr("Filter Status", "筛选状态")}
          value={filter}
          onChange={(v) => setFilter(v as SearchFilter)}
        >
          <List.Dropdown.Item title={tr("Open", "进行中")} value="open" />
          <List.Dropdown.Item title={tr("All Tasks", "全部任务")} value="all" />
          <List.Dropdown.Item
            title={tr("Assigned to Me", "分配给我")}
            value="me"
          />
          <List.Dropdown.Item title={tr("Overdue", "已逾期")} value="overdue" />
          <List.Dropdown.Item title={tr("Completed", "已完成")} value="done" />
        </List.Dropdown>
      }
    >
      {activeTimer && (
        <List.Section title={tr("Active Timer", "当前正在计时")}>
          <List.Item
            key={`active-${activeTimer.taskId}`}
            title={activeTimer.taskTitle}
            subtitle={activeTimer.boardTitle}
            icon={{ source: Icon.Stopwatch, tintColor: Color.Red }}
            accessories={[
              {
                tag: {
                  value: tr(
                    `● Running ${formatElapsed(elapsedMs)}`,
                    `● 计时中 ${formatElapsed(elapsedMs)}`,
                  ),
                  color: Color.Red,
                },
              },
            ]}
            detail={
              <List.Item.Detail
                markdown={tr(
                  `## 🔴 Active Timer\n\n**Task**: ${activeTimer.taskTitle}\n\n**Board**: ${activeTimer.boardTitle ?? `#${activeTimer.boardId}`}\n\n**Elapsed**: \`${formatElapsed(elapsedMs)}\`\n\nPress **Enter** to stop the timer and log elapsed time to this task.`,
                  `## 🔴 正在计时\n\n**任务**：${activeTimer.taskTitle}\n\n**看板**：${activeTimer.boardTitle ?? `#${activeTimer.boardId}`}\n\n**已计时**：\`${formatElapsed(elapsedMs)}\`\n\n按 **Enter** 停止计时并将工时追加到该任务。`,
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
                <Action.Push
                  title={tr("View Time History", "查看该任务工时历史")}
                  icon={Icon.Clock}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                  target={
                    <TimeTracksView
                      boardId={activeTimer.boardId}
                      task={{
                        id: activeTimer.taskId,
                        title: activeTimer.taskTitle,
                      }}
                    />
                  }
                />
                <Action.Push
                  title={tr("Log Time Manually", "手动补充工时")}
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd"], key: "t" }}
                  target={
                    <LogTimeForm
                      boardId={activeTimer.boardId}
                      task={{
                        id: activeTimer.taskId,
                        title: activeTimer.taskTitle,
                      }}
                    />
                  }
                />
                <Action
                  title={tr("Discard Active Timer", "丢弃当前计时（不提交）")}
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

      {tasks.length === 0 && !isLoading ? (
        <List.EmptyView
          title={
            searchText
              ? tr(
                  `No tasks found for "${searchText}"`,
                  `未找到「${searchText}」相关任务`,
                )
              : tr("No matching tasks", "暂无匹配任务")
          }
          description={tr(
            "Search by keyword or #ID, or change the status filter",
            "可输入关键词或 #任务ID 搜索，或切换右上角筛选条件",
          )}
        />
      ) : (
        <List.Section
          title={
            searchText
              ? tr(
                  `Results (${tasks.length}${data?.hasMore ? "+" : ""})`,
                  `搜索结果 (${tasks.length}${data?.hasMore ? "+" : ""})`,
                )
              : tr(`Tasks (${tasks.length})`, `任务列表 (${tasks.length})`)
          }
        >
          {tasks.map((task) => {
            const boardId = Number(task.board_id ?? task.board?.id);
            const isClosed = task.status === "closed";
            const isTiming = activeTimer?.taskId === task.id;
            const elapsedText = isTiming ? formatElapsed(elapsedMs) : undefined;
            const isOverdue = Boolean(task.is_overdue || task.isOverdue);

            return (
              <List.Item
                key={`${boardId}-${task.id}`}
                title={task.title}
                subtitle={
                  isTiming
                    ? tr(`● Running ${elapsedText}`, `● 计时中 ${elapsedText}`)
                    : task.stage?.title
                }
                icon={
                  isTiming
                    ? { source: Icon.Stopwatch, tintColor: Color.Red }
                    : {
                        source: isClosed ? Icon.CheckCircle : Icon.Circle,
                        tintColor: isClosed
                          ? Color.Green
                          : isOverdue
                            ? Color.Red
                            : priorityColor(task.priority),
                      }
                }
                accessories={
                  showDetail
                    ? isTiming
                      ? [
                          {
                            tag: {
                              value: `⏱ ${elapsedText}`,
                              color: Color.Red,
                            },
                          },
                        ]
                      : undefined
                    : [
                        ...(isTiming
                          ? [
                              {
                                tag: {
                                  value: `⏱ ${elapsedText}`,
                                  color: Color.Red,
                                },
                              },
                            ]
                          : []),
                        ...(task.board?.title
                          ? [
                              {
                                tag: {
                                  value: task.board.title,
                                  color: Color.Blue,
                                },
                              },
                            ]
                          : []),
                        ...(task.due_at
                          ? [
                              {
                                tag: {
                                  value: task.due_at.slice(0, 10),
                                  color: isOverdue
                                    ? Color.Red
                                    : Color.SecondaryText,
                                },
                              },
                            ]
                          : []),
                      ]
                }
                detail={
                  <List.Item.Detail
                    markdown={`## ${isTiming ? `🔴 [${tr("Running", "计时中")} ${elapsedText}] ` : ""}${task.title}\n\n${stripHtml(task.description) || tr("*No description*", "*无描述*")}`}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title={tr("Board", "看板")}
                          text={task.board?.title ?? `#${boardId}`}
                        />
                        <List.Item.Detail.Metadata.Label
                          title={tr("Stage", "阶段")}
                          text={task.stage?.title ?? "-"}
                        />
                        <List.Item.Detail.Metadata.Label
                          title={tr("Status", "状态")}
                          text={
                            isClosed
                              ? tr("Completed", "已完成")
                              : isOverdue
                                ? tr("Overdue", "已逾期")
                                : tr("Open", "进行中")
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title={tr("Priority", "优先级")}
                          text={task.priority || tr("None", "无")}
                        />
                        <List.Item.Detail.Metadata.Label
                          title={tr("Due Date", "截止日期")}
                          text={task.due_at || tr("Not set", "未设置")}
                        />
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
                    boardId={boardId}
                    boardTitle={task.board?.title}
                    task={task}
                    activeTimer={activeTimer}
                    onToggleTimer={handleToggleTimer}
                    onDiscardTimer={handleDiscardTimer}
                    onRevalidate={revalidate}
                    onToggleDetail={() => setShowDetail((v) => !v)}
                  />
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
