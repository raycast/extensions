import {
  Action,
  ActionPanel,
  Color,
  Icon,
  launchCommand,
  LaunchType,
  List,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listBoards } from "./api/boards";
import { getBoardPortalUrl, getPortalPageUrl } from "./api/client";
import {
  DashboardCategory,
  getDashboardCategories,
  getDashboardTasks,
} from "./api/dashboard";
import { getTimesheetReport } from "./api/reports";
import { Task } from "./api/types";
import { formatDateYMD, formatElapsed, formatMinutes } from "./utils/format";
import { tr } from "./utils/i18n";
import { useActiveTimer } from "./utils/timer";
import { BoardTasksView, priorityColor } from "./views/BoardTasksView";
import { TaskActionPanel } from "./views/TaskActionPanel";

type DashboardViewFilter = "overview" | DashboardCategory;

export default function Command() {
  const [filter, setFilter] = useState<DashboardViewFilter>("overview");
  const {
    activeTimer,
    elapsedMs,
    handleToggleTimer,
    handleStopTimer,
    handleDiscardTimer,
  } = useActiveTimer();

  const {
    data: dashboard,
    isLoading: loadingDash,
    revalidate: revalidateDash,
  } = useCachedPromise(async () => getDashboardTasks(), []);

  const {
    data: boards = [],
    isLoading: loadingBoards,
    revalidate: revalidateBoards,
  } = useCachedPromise(async () => listBoards(), []);

  const today = formatDateYMD(new Date());
  const { data: todayMinutes = 0, revalidate: revalidateTodayTime } =
    useCachedPromise(
      async (dateStr: string) => {
        try {
          const timings = await getTimesheetReport({
            start_date: dateStr,
            end_date: dateStr,
          });
          return timings.reduce(
            (sum, item) => sum + Number(item.total || 0),
            0,
          );
        } catch {
          return 0;
        }
      },
      [today],
    );

  function revalidateAll() {
    revalidateDash();
    revalidateBoards();
    revalidateTodayTime();
  }

  const counts = dashboard?.counts ?? {};
  const data = dashboard?.data ?? {};
  const categories = getDashboardCategories();

  const sortByDueAsc = (list: Task[]): Task[] =>
    list.slice().sort((a, b) => {
      const aTime = a.due_at ? Date.parse(a.due_at.replace(" ", "T")) : NaN;
      const bTime = b.due_at ? Date.parse(b.due_at.replace(" ", "T")) : NaN;
      if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
      if (Number.isNaN(aTime)) return 1;
      if (Number.isNaN(bTime)) return -1;
      return aTime - bTime;
    });

  const renderTaskRow = (task: Task, sectionPrefix: string) => {
    const boardId = Number(task.board_id ?? task.board?.id);
    const isClosed = task.status === "closed";
    const isTiming = activeTimer?.taskId === task.id;
    const elapsedText = isTiming ? formatElapsed(elapsedMs) : undefined;
    const isOverdue = sectionPrefix === "overdue" || Boolean(task.isOverdue);

    return (
      <List.Item
        key={`${sectionPrefix}-${boardId}-${task.id}`}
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
        accessories={[
          ...(isTiming
            ? [{ tag: { value: `⏱ ${elapsedText}`, color: Color.Red } }]
            : []),
          ...(task.due_at
            ? [
                {
                  tag: {
                    value: task.due_at.slice(0, 16),
                    color: isOverdue ? Color.Red : Color.SecondaryText,
                  },
                },
              ]
            : []),
          ...(task.board?.title
            ? [{ tag: { value: task.board.title, color: Color.Blue } }]
            : []),
        ]}
        actions={
          <TaskActionPanel
            boardId={boardId}
            boardTitle={task.board?.title}
            task={task}
            activeTimer={activeTimer}
            onToggleTimer={handleToggleTimer}
            onDiscardTimer={handleDiscardTimer}
            onRevalidate={revalidateAll}
          />
        }
      />
    );
  };

  const overviewOrder: DashboardCategory[] = [
    "overdue",
    "due_today",
    "upcoming",
    "assigned",
    "mentioned",
  ];
  const overviewCategories = overviewOrder
    .map((key) => categories.find((c) => c.key === key)!)
    .filter(Boolean);

  const categoriesToRender =
    filter === "overview"
      ? overviewCategories.filter((c) => (data[c.key]?.length ?? 0) > 0)
      : categories.filter((c) => c.key === filter);

  return (
    <List
      isLoading={loadingDash || loadingBoards}
      searchBarPlaceholder={tr(
        "Filter dashboard tasks (Enter to start/stop timer)…",
        "筛选仪表盘任务（按 Enter 开始/停止计时）…",
      )}
      searchBarAccessory={
        <List.Dropdown
          tooltip={tr("Task Category", "任务分类")}
          value={filter}
          onChange={(v) => setFilter(v as DashboardViewFilter)}
        >
          <List.Dropdown.Item
            title={tr("Overview Dashboard", "总览仪表盘")}
            value="overview"
          />
          <List.Dropdown.Section title={tr("My Tasks", "我的任务分类")}>
            {categories.map((c) => (
              <List.Dropdown.Item
                key={c.key}
                title={`${c.label} (${counts[c.key] ?? 0})`}
                value={c.key}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.Section title={tr("Overview", "概览")}>
        {activeTimer && (
          <List.Item
            key={`dash-active-${activeTimer.taskId}`}
            title={tr(
              `Timing: ${activeTimer.taskTitle}`,
              `正在计时：${activeTimer.taskTitle}`,
            )}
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
            actions={
              <ActionPanel>
                <Action
                  title={tr("Stop Timer & Log Time", "停止计时并记录工时")}
                  icon={{ source: Icon.Stop, tintColor: Color.Red }}
                  onAction={async () => {
                    await handleStopTimer();
                    revalidateAll();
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
        )}

        <List.Item
          key="dash-summary"
          title={tr("Workspace Summary", "全局任务概览")}
          subtitle={tr(
            `Logged today: ${formatMinutes(todayMinutes)}`,
            `今日已记录工时：${formatMinutes(todayMinutes)}`,
          )}
          icon={{ source: Icon.BarChart, tintColor: Color.Blue }}
          accessories={[
            {
              tag: {
                value: tr(
                  `Boards ${counts.all_boards ?? boards.length}`,
                  `看板 ${counts.all_boards ?? boards.length}`,
                ),
                color: Color.Blue,
              },
            },
            {
              tag: {
                value: tr(
                  `Tasks ${counts.all_tasks ?? 0}`,
                  `任务 ${counts.all_tasks ?? 0}`,
                ),
                color: Color.SecondaryText,
              },
            },
            {
              tag: {
                value: tr(
                  `Overdue ${counts.overdue ?? 0}`,
                  `逾期 ${counts.overdue ?? 0}`,
                ),
                color:
                  (counts.overdue ?? 0) > 0 ? Color.Red : Color.SecondaryText,
              },
            },
            {
              tag: {
                value: tr(
                  `Done ${counts.completed ?? 0}`,
                  `完成 ${counts.completed ?? 0}`,
                ),
                color: Color.Green,
              },
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title={tr("Open Reports", "打开报表")}
                icon={Icon.LineChart}
                onAction={() =>
                  launchCommand({
                    name: "reports",
                    type: LaunchType.UserInitiated,
                  })
                }
              />
              <Action
                title={tr("Search All Tasks", "跨看板搜索任务")}
                icon={Icon.MagnifyingGlass}
                shortcut={{ modifiers: ["cmd"], key: "k" }}
                onAction={() =>
                  launchCommand({
                    name: "search-tasks",
                    type: LaunchType.UserInitiated,
                  })
                }
              />
              <Action.OpenInBrowser
                title={tr("Open Dashboard in Browser", "在浏览器打开仪表盘")}
                url={getPortalPageUrl("dashboard")}
              />
              <Action
                title={tr("Refresh", "刷新")}
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={revalidateAll}
              />
            </ActionPanel>
          }
        />
      </List.Section>

      {categoriesToRender.map((cat) => {
        const rawItems = data[cat.key] ?? [];
        const items =
          cat.key === "overdue" || cat.key === "upcoming"
            ? sortByDueAsc(rawItems)
            : rawItems;
        return (
          <List.Section
            key={cat.key}
            title={`${cat.label} (${counts[cat.key] ?? items.length})`}
          >
            {items.length === 0 ? (
              <List.Item
                title={tr(
                  `No tasks in "${cat.label}"`,
                  `「${cat.label}」暂无任务`,
                )}
                icon={Icon.CheckCircle}
                actions={
                  <ActionPanel>
                    <Action
                      title={tr("Refresh", "刷新")}
                      icon={Icon.ArrowClockwise}
                      onAction={revalidateAll}
                    />
                  </ActionPanel>
                }
              />
            ) : (
              items.map((t) => renderTaskRow(t, cat.key))
            )}
          </List.Section>
        );
      })}

      {filter === "overview" && boards.length > 0 && (
        <List.Section
          title={tr(
            `My Boards (${boards.length})`,
            `我的看板 (${boards.length})`,
          )}
        >
          {boards.slice(0, 10).map((board) => (
            <List.Item
              key={`board-${board.id}`}
              title={board.title}
              subtitle={board.description ?? undefined}
              icon={{
                source: Icon.AppWindowGrid2x2,
                tintColor:
                  (typeof board.background === "object" &&
                    board.background?.color) ||
                  Color.Blue,
              }}
              accessories={[{ tag: board.type }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={tr("Open Board Tasks", "打开看板任务")}
                    icon={Icon.List}
                    target={<BoardTasksView board={board} />}
                  />
                  <Action.OpenInBrowser
                    title={tr("Open Board in Browser", "在浏览器打开看板")}
                    url={getBoardPortalUrl(board.id)}
                  />
                  <Action
                    title={tr("Refresh", "刷新")}
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={revalidateAll}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
