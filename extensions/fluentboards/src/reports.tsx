import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listBoards } from "./api/boards";
import { getPortalPageUrl } from "./api/client";
import {
  ActivityReport,
  getActivityReport,
  getOverviewReport,
  getTasksReport,
  getTimesheetReport,
  OverviewReport,
  TasksReport,
  TimesheetTask,
} from "./api/reports";
import {
  DateRangePreset,
  formatMinutes,
  getDateRange,
  getDateRangePresets,
  renderBar,
  stripHtml,
  truncate,
} from "./utils/format";
import { tr } from "./utils/i18n";

function priorityLabel(key: string, fallback: string): string {
  switch (key) {
    case "urgent":
      return tr("Urgent", "紧急");
    case "high":
      return tr("High", "高");
    case "medium":
      return tr("Medium", "中");
    case "low":
      return tr("Low", "低");
    case "none":
      return tr("None", "无");
    default:
      return fallback;
  }
}

function dueLabel(key: string, fallback: string): string {
  switch (key) {
    case "overdue":
      return tr("Overdue", "已逾期");
    case "today":
      return tr("Due Today", "今日到期");
    case "next7days":
      return tr("Next 7 Days", "未来 7 天");
    case "later":
      return tr("Later", "更晚");
    case "no_due_date":
      return tr("No Due Date", "无截止日期");
    default:
      return fallback;
  }
}

function completionLabel(key: string, fallback: string): string {
  switch (key) {
    case "completed":
      return tr("Completed in Range", "区间内已完成");
    case "incomplete":
      return tr("Still Open", "仍在进行中");
    case "completed_earlier":
      return tr("Completed Earlier", "更早已完成");
    default:
      return fallback;
  }
}

interface AllReports {
  overview: OverviewReport | null;
  tasks: TasksReport | null;
  timesheet: TimesheetTask[];
  timesheetError?: string;
  activity: ActivityReport | null;
}

function buildOverviewMarkdown(
  overview: OverviewReport | null,
  totalLoggedMinutes: number,
  rangeLabel: string,
  rangeText: string,
  boardTitle: string,
): string {
  if (!overview) return tr("No overview data available.", "暂无概览数据。");
  const s = overview.stats;
  const pct = s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0;

  return [
    `# ${tr("Overview Report", "概览报表")}`,
    `**${tr("Scope", "范围")}**: ${boardTitle} · ${rangeLabel} (\`${rangeText}\`)`,
    ``,
    `| ${tr("Metric", "指标")} | ${tr("Value", "数值")} |`,
    `| --- | ---: |`,
    `| ${tr("Total Tasks", "任务总数")} | **${s.total}** |`,
    `| ${tr("Completed", "已完成")} | **${s.completed}** (${pct}%) |`,
    `| ${tr("Overdue", "已逾期")} | **${s.overdue}** |`,
    `| ${tr("Active Members", "活跃成员")} | **${s.activeMembers}** |`,
    `| ${tr("Estimated Time", "预估时间")} | **${s.estimatedTime || "0h"}** |`,
    `| ${tr("Logged Time in Range", "区间已记录工时")} | **${formatMinutes(totalLoggedMinutes)}** |`,
    ``,
    `### ${tr("Completion Progress", "完成进度")}`,
    `\`${renderBar(s.completed, Math.max(1, s.total), 24)}\` **${pct}%** (${s.completed}/${s.total})`,
  ].join("\n");
}

function buildBoardsBarMarkdown(overview: OverviewReport | null): string {
  const rows = overview?.tasksByBoard ?? [];
  if (rows.length === 0) {
    return `# ${tr("Tasks by Board", "按看板统计任务")}\n\n${tr("No tasks in this date range.", "该时间范围内暂无任务。")}`;
  }
  const max = Math.max(...rows.map((r) => r.total), 1);
  const lines = rows
    .slice()
    .sort((a, b) => b.total - a.total)
    .map(
      (r) =>
        `| ${truncate(r.title, 18)} | \`${renderBar(r.total, max, 18)}\` | **${r.total}** |`,
    );
  return [
    `# ${tr("Tasks by Board", "按看板统计任务")}`,
    ``,
    `| ${tr("Board", "看板")} | ${tr("Distribution", "分布")} | ${tr("Tasks", "任务数")} |`,
    `| --- | --- | ---: |`,
    ...lines,
  ].join("\n");
}

function buildPriorityDueMarkdown(overview: OverviewReport | null): string {
  if (!overview) return tr("No data available.", "暂无数据。");
  const pItems = overview.priority?.items ?? [];
  const pTotal =
    overview.priority?.total || pItems.reduce((a, b) => a + b.value, 0);
  const pMax = Math.max(...pItems.map((i) => i.value), 1);

  const dItems = overview.dueDate ?? [];
  const dMax = Math.max(...dItems.map((i) => i.value), 1);

  const cItems = overview.completion ?? [];
  const cMax = Math.max(...cItems.map((i) => i.value), 1);

  return [
    `# ${tr(`Priority Distribution (${pTotal})`, `优先级分布（共 ${pTotal} 项）`)}`,
    ``,
    `| ${tr("Priority", "优先级")} | ${tr("Distribution", "分布")} | ${tr("Count", "数量")} |`,
    `| --- | --- | ---: |`,
    ...pItems.map(
      (i) =>
        `| ${priorityLabel(i.key, i.label)} | \`${renderBar(i.value, pMax, 16)}\` | **${i.value}** |`,
    ),
    ``,
    `# ${tr("Due Date Distribution (Open Tasks)", "截止日期分布（进行中任务）")}`,
    ``,
    `| ${tr("Bucket", "分类")} | ${tr("Distribution", "分布")} | ${tr("Count", "数量")} |`,
    `| --- | --- | ---: |`,
    ...dItems.map(
      (i) =>
        `| ${dueLabel(i.key, i.label)} | \`${renderBar(i.value, dMax, 16)}\` | **${i.value}** |`,
    ),
    ``,
    `# ${tr("Completion Breakdown", "完成状态分布")}`,
    ``,
    `| ${tr("Status", "状态")} | ${tr("Distribution", "分布")} | ${tr("Count", "数量")} |`,
    `| --- | --- | ---: |`,
    ...cItems.map(
      (i) =>
        `| ${completionLabel(i.key, i.label)} | \`${renderBar(i.value, cMax, 16)}\` | **${i.value}** |`,
    ),
  ].join("\n");
}

function buildWorkloadMarkdown(overview: OverviewReport | null): string {
  const members = overview?.assigneeWorkload ?? [];
  if (members.length === 0) {
    return `# ${tr("Assignee Workload", "成员工作负载")}\n\n${tr("No assigned tasks in this range.", "暂无分配给成员的任务。")}`;
  }
  return [
    `# ${tr("Assignee Workload", "成员工作负载")}`,
    ``,
    `| ${tr("Member", "成员")} | ${tr("Open", "进行中")} | ${tr("Done", "已完成")} | ${tr("Overdue", "逾期")} | ${tr("Est.", "预估")} | ${tr("Workload", "负载")} |`,
    `| --- | ---: | ---: | ---: | ---: | --- |`,
    ...members.map(
      (m) =>
        `| ${m.name} | ${m.open} | ${m.completed} | ${m.overdue} | ${m.estimated || "-"} | \`${renderBar(m.workload, 100, 10)}\` ${m.workload}% |`,
    ),
  ].join("\n");
}

function buildTimesheetByTaskMarkdown(
  timings: TimesheetTask[],
  err?: string,
): string {
  if (err) {
    return `# ${tr("Timesheet (by Task)", "工时表（按任务）")}\n\n> ${tr(`Unable to load timesheet: ${err}`, `无法加载工时表：${err}`)}`;
  }
  if (timings.length === 0) {
    return `# ${tr("Timesheet (by Task)", "工时表（按任务）")}\n\n${tr("No time logs in this date range.", "该时间范围内暂无工时记录。")}`;
  }
  const totalMins = timings.reduce((sum, t) => sum + Number(t.total || 0), 0);
  const sorted = timings.slice().sort((a, b) => b.total - a.total);
  const max = Math.max(...sorted.map((t) => t.total), 1);

  const boardMap = new Map<string, number>();
  for (const t of sorted) {
    const bTitle = t.board?.title ?? tr("Uncategorized", "未分类");
    boardMap.set(bTitle, (boardMap.get(bTitle) ?? 0) + Number(t.total || 0));
  }
  const boardRows = Array.from(boardMap.entries()).sort((a, b) => b[1] - a[1]);
  const maxBoard = Math.max(...boardRows.map(([, m]) => m), 1);

  return [
    `# ${tr("Timesheet Summary", "工时表汇总")}`,
    `**${tr("Total Logged", "总计工时")}**: **${formatMinutes(totalMins)}** (${tr(`${sorted.length} tasks`, `共 ${sorted.length} 个任务`)})`,
    ``,
    `## ${tr("By Board", "按看板汇总")}`,
    `| ${tr("Board", "看板")} | ${tr("Distribution", "分布")} | ${tr("Time", "工时")} |`,
    `| --- | --- | ---: |`,
    ...boardRows.map(
      ([b, mins]) =>
        `| ${truncate(b, 18)} | \`${renderBar(mins, maxBoard, 16)}\` | **${formatMinutes(mins)}** |`,
    ),
    ``,
    `## ${tr("By Task", "按任务汇总")}`,
    `| ${tr("Task", "任务")} | ${tr("Board", "看板")} | ${tr("Distribution", "分布")} | ${tr("Time", "工时")} |`,
    `| --- | --- | --- | ---: |`,
    ...sorted.map(
      (t) =>
        `| ${truncate(t.title, 20)} | ${truncate(t.board?.title ?? "-", 12)} | \`${renderBar(t.total, max, 12)}\` | **${formatMinutes(t.total)}** |`,
    ),
  ].join("\n");
}

function buildTimesheetByDayMarkdown(
  timings: TimesheetTask[],
  err?: string,
): string {
  if (err) {
    return `# ${tr("Timesheet (Daily Log)", "工时明细（按天）")}\n\n> ${tr(`Unable to load timesheet: ${err}`, `无法加载工时表：${err}`)}`;
  }
  if (timings.length === 0) {
    return `# ${tr("Timesheet (Daily Log)", "工时明细（按天）")}\n\n${tr("No time logs in this date range.", "该时间范围内暂无工时记录。")}`;
  }

  interface FlatEntry {
    date: string;
    taskTitle: string;
    boardTitle: string;
    minutes: number;
    user: string;
    message: string;
  }

  const byDay = new Map<string, FlatEntry[]>();
  for (const task of timings) {
    for (const entry of task.times ?? []) {
      const date =
        (entry.completed_at || "").slice(0, 10) || tr("Unknown", "未知日期");
      const list = byDay.get(date) ?? [];
      list.push({
        date,
        taskTitle: task.title,
        boardTitle: task.board?.title ?? "",
        minutes: Number(entry.billable_minutes || 0),
        user: entry.user?.name ?? "",
        message: stripHtml(entry.message),
      });
      byDay.set(date, list);
    }
  }

  const days = Array.from(byDay.entries()).sort((a, b) =>
    b[0].localeCompare(a[0]),
  );
  const dailyTotals = days.map(([, entries]) =>
    entries.reduce((s, e) => s + e.minutes, 0),
  );
  const maxDay = Math.max(...dailyTotals, 1);

  const lines: string[] = [
    `# ${tr("Daily Time Trend", "每日工时趋势")}`,
    ``,
    `| ${tr("Date", "日期")} | ${tr("Distribution", "分布")} | ${tr("Total", "合计")} |`,
    `| --- | --- | ---: |`,
    ...days.map(([day], idx) => {
      const mins = dailyTotals[idx];
      return `| ${day} | \`${renderBar(mins, maxDay, 18)}\` | **${formatMinutes(mins)}** |`;
    }),
    ``,
    `# ${tr("Time Log Details", "工时记录明细")}`,
  ];

  for (const [day, entries] of days) {
    const daySum = entries.reduce((s, e) => s + e.minutes, 0);
    lines.push(`\n### ${day} (${formatMinutes(daySum)})`);
    for (const e of entries) {
      const note = e.message ? ` — ${truncate(e.message, 40)}` : "";
      lines.push(
        `- **${formatMinutes(e.minutes)}** · ${e.taskTitle} *(${e.boardTitle})*${note}`,
      );
    }
  }

  return lines.join("\n");
}

function buildTasksReportMarkdown(report: TasksReport | null): string {
  if (!report) {
    return `# ${tr("Tasks Report", "任务分析")}\n\n${tr("No data available.", "暂无数据。")}`;
  }

  const sections: string[] = [`# ${tr("Tasks Report", "任务分析报表")}`];

  if (report.byLabel?.length) {
    const max = Math.max(...report.byLabel.map((l) => l.total), 1);
    sections.push(
      `\n## ${tr("By Label", "按标签统计")}`,
      `| ${tr("Label", "标签")} | ${tr("Distribution", "分布")} | ${tr("Tasks", "任务数")} |`,
      `| --- | --- | ---: |`,
      ...report.byLabel.map(
        (l) =>
          `| ${l.title} | \`${renderBar(l.total, max, 16)}\` | **${l.total}** |`,
      ),
    );
  }

  if (report.byAssignee?.length) {
    const max = Math.max(...report.byAssignee.map((u) => u.total), 1);
    sections.push(
      `\n## ${tr("By Assignee", "按负责人统计")}`,
      `| ${tr("Assignee", "负责人")} | ${tr("Distribution", "分布")} | ${tr("Done / Total", "完成 / 总计")} |`,
      `| --- | --- | ---: |`,
      ...report.byAssignee.map(
        (u) =>
          `| ${u.name} | \`${renderBar(u.total, max, 14)}\` | ${u.completed} / **${u.total}** |`,
      ),
    );
  }

  if (report.byStage?.length) {
    const max = Math.max(
      ...report.byStage.map((s) => Number(s.total ?? s.value ?? 0)),
      1,
    );
    sections.push(
      `\n## ${tr("By Stage", "按阶段统计")}`,
      `| ${tr("Stage", "阶段")} | ${tr("Distribution", "分布")} | ${tr("Tasks", "任务数")} |`,
      `| --- | --- | ---: |`,
      ...report.byStage.map((s) => {
        const val = Number(s.total ?? s.value ?? 0);
        return `| ${s.title ?? s.label ?? "-"} | \`${renderBar(val, max, 14)}\` | **${val}** |`;
      }),
    );
  }

  if (report.recentlyCompleted?.length) {
    sections.push(
      `\n## ${tr(`Recently Completed (${report.recentlyCompleted.length})`, `最近完成任务 (${report.recentlyCompleted.length})`)}`,
      ...report.recentlyCompleted
        .slice(0, 15)
        .map(
          (t) =>
            `- **${t.title}** · ${t.board}${t.stage ? ` / ${t.stage}` : ""}${t.estimated ? ` (${t.estimated})` : ""}`,
        ),
    );
  } else {
    sections.push(
      `\n## ${tr("Recently Completed", "最近完成任务")}\n\n${tr("No completed tasks in this date range.", "该时间范围内暂无已完成任务。")}`,
    );
  }

  return sections.join("\n");
}

function buildActivityMarkdown(report: ActivityReport | null): string {
  if (!report) {
    return `# ${tr("Activity Report", "动态报表")}\n\n${tr("No activity data available.", "暂无动态数据。")}`;
  }
  const st = report.stats;
  const byType = report.byType ?? [];
  const maxType = Math.max(...byType.map((t) => t.value), 1);

  const lines: string[] = [
    `# ${tr("Activity Report", "动态报表")}`,
    ``,
    `| ${tr("Created", "新建任务")} | ${tr("Stage Moves", "阶段变更")} | ${tr("Comments", "新增评论")} | ${tr("Subtasks", "新增子任务")} | ${tr("Attachments", "新增附件")} |`,
    `| ---: | ---: | ---: | ---: | ---: |`,
    `| **${st.tasksCreated}** | **${st.stageChanged}** | **${st.commentsAdded}** | **${st.subtasksCreated}** | **${st.attachmentsAdded}** |`,
  ];

  if (byType.length > 0) {
    lines.push(
      ``,
      `## ${tr("By Activity Type", "按动态类型分布")}`,
      `| ${tr("Type", "类型")} | ${tr("Distribution", "分布")} | ${tr("Count", "次数")} |`,
      `| --- | --- | ---: |`,
      ...byType.map(
        (t) =>
          `| ${t.label} | \`${renderBar(t.value, maxType, 16)}\` | **${t.value}** |`,
      ),
    );
  }

  if (report.recent?.length) {
    lines.push(
      ``,
      `## ${tr(`Recent Activity (${report.recent.length})`, `最近动态 (${report.recent.length})`)}`,
      ...report.recent
        .slice(0, 20)
        .map(
          (r) => `- **${r.actor}** ${r.action} "${r.subject}" · *${r.date}*`,
        ),
    );
  }

  return lines.join("\n");
}

export default function Command() {
  const [preset, setPreset] = useState<DateRangePreset>("last7");
  const [boardId, setBoardId] = useState<string>("all");

  const range = getDateRange(preset);
  const presets = getDateRangePresets();
  const { data: boards = [] } = useCachedPromise(async () => listBoards(), []);

  const selectedBoard = boards.find((b) => String(b.id) === boardId);
  const boardTitle = selectedBoard?.title ?? tr("All Boards", "全部看板");

  const { data, isLoading, revalidate } = useCachedPromise(
    async (start: string, end: string, bId: string): Promise<AllReports> => {
      const params = {
        start_date: start,
        end_date: end,
        board_id: bId === "all" ? undefined : Number(bId),
      };

      const [overview, tasks, activity, timesheetResult] = await Promise.all([
        getOverviewReport(params).catch(() => null),
        getTasksReport(params).catch(() => null),
        getActivityReport(params).catch(() => null),
        getTimesheetReport(params)
          .then((list) => ({ list, err: undefined as string | undefined }))
          .catch((e) => ({
            list: [] as TimesheetTask[],
            err: e instanceof Error ? e.message : String(e),
          })),
      ]);

      return {
        overview,
        tasks,
        activity,
        timesheet: timesheetResult.list,
        timesheetError: timesheetResult.err,
      };
    },
    [range.start, range.end, boardId],
  );

  const totalLoggedMinutes = (data?.timesheet ?? []).reduce(
    (sum, t) => sum + Number(t.total || 0),
    0,
  );
  const rangeText = `${range.start} ~ ${range.end}`;

  const renderActions = (copyContent: string) => (
    <ActionPanel>
      <ActionPanel.Submenu
        title={tr(`Board: ${boardTitle}`, `切换看板（当前：${boardTitle}）`)}
        icon={Icon.AppWindowGrid2x2}
        shortcut={{ modifiers: ["cmd"], key: "b" }}
      >
        <Action
          title={tr("All Boards", "全部看板")}
          onAction={() => setBoardId("all")}
        />
        {boards.map((b) => (
          <Action
            key={b.id}
            title={b.title}
            onAction={() => setBoardId(String(b.id))}
          />
        ))}
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title={tr(
          `Date Range: ${range.label}`,
          `切换时间范围（当前：${range.label}）`,
        )}
        icon={Icon.Calendar}
        shortcut={{ modifiers: ["cmd"], key: "t" }}
      >
        {presets.map((p) => (
          <Action
            key={p.value}
            title={p.label}
            onAction={() => setPreset(p.value)}
          />
        ))}
      </ActionPanel.Submenu>
      <Action.CopyToClipboard
        title={tr("Copy Report as Markdown", "复制当前报表 (Markdown)")}
        content={copyContent}
        shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
      />
      <Action.OpenInBrowser
        title={tr("Open Reports in Browser", "在浏览器打开报表")}
        url={getPortalPageUrl("reports")}
        shortcut={{ modifiers: ["cmd"], key: "o" }}
      />
      <Action
        title={tr("Refresh Reports", "刷新报表")}
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  const overviewMd = buildOverviewMarkdown(
    data?.overview ?? null,
    totalLoggedMinutes,
    range.label,
    rangeText,
    boardTitle,
  );
  const boardsMd = buildBoardsBarMarkdown(data?.overview ?? null);
  const priorityDueMd = buildPriorityDueMarkdown(data?.overview ?? null);
  const workloadMd = buildWorkloadMarkdown(data?.overview ?? null);
  const timesheetTaskMd = buildTimesheetByTaskMarkdown(
    data?.timesheet ?? [],
    data?.timesheetError,
  );
  const timesheetDayMd = buildTimesheetByDayMarkdown(
    data?.timesheet ?? [],
    data?.timesheetError,
  );
  const tasksMd = buildTasksReportMarkdown(data?.tasks ?? null);
  const activityMd = buildActivityMarkdown(data?.activity ?? null);

  const stats = data?.overview?.stats;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      navigationTitle={`${tr("Reports", "报表")} · ${boardTitle} · ${range.label}`}
      searchBarPlaceholder={tr(
        "Filter report sections (⌘B to switch board)…",
        "筛选报表维度（⌘B 切换看板）…",
      )}
      searchBarAccessory={
        <List.Dropdown
          tooltip={tr("Date Range", "时间范围")}
          value={preset}
          onChange={(v) => setPreset(v as DateRangePreset)}
        >
          {presets.map((p) => (
            <List.Dropdown.Item key={p.value} title={p.label} value={p.value} />
          ))}
        </List.Dropdown>
      }
    >
      <List.Section title={`${tr("Overview", "概览")} (${rangeText})`}>
        <List.Item
          title={tr("Overview Summary", "总览统计")}
          icon={{ source: Icon.BarChart, tintColor: Color.Blue }}
          accessories={
            stats ? [{ tag: `${stats.completed}/${stats.total}` }] : undefined
          }
          detail={
            <List.Item.Detail
              markdown={overviewMd}
              metadata={
                stats ? (
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title={tr("Board", "筛选看板")}
                      text={boardTitle}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Date Range", "时间范围")}
                      text={rangeText}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Total Tasks", "任务总数")}
                      text={String(stats.total)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Completed", "已完成")}
                      text={String(stats.completed)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Overdue", "已逾期")}
                      text={String(stats.overdue)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Estimated Time", "预估时间")}
                      text={stats.estimatedTime || "0h"}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={tr("Logged Time", "已记录工时")}
                      text={formatMinutes(totalLoggedMinutes)}
                    />
                  </List.Item.Detail.Metadata>
                ) : undefined
              }
            />
          }
          actions={renderActions(overviewMd)}
        />

        <List.Item
          title={tr("Tasks by Board", "按看板统计任务")}
          icon={{ source: Icon.AppWindowGrid2x2, tintColor: Color.Purple }}
          accessories={[
            {
              tag: tr(
                `${data?.overview?.tasksByBoard?.length ?? 0} boards`,
                `${data?.overview?.tasksByBoard?.length ?? 0} 个看板`,
              ),
            },
          ]}
          detail={<List.Item.Detail markdown={boardsMd} />}
          actions={renderActions(boardsMd)}
        />

        <List.Item
          title={tr("Priority & Due Dates", "优先级与截止日期分布")}
          icon={{ source: Icon.Gauge, tintColor: Color.Orange }}
          detail={<List.Item.Detail markdown={priorityDueMd} />}
          actions={renderActions(priorityDueMd)}
        />

        <List.Item
          title={tr("Assignee Workload", "成员工作负载")}
          icon={{ source: Icon.TwoPeople, tintColor: Color.Green }}
          accessories={[
            {
              tag: tr(
                `${data?.overview?.assigneeWorkload?.length ?? 0} members`,
                `${data?.overview?.assigneeWorkload?.length ?? 0} 人`,
              ),
            },
          ]}
          detail={<List.Item.Detail markdown={workloadMd} />}
          actions={renderActions(workloadMd)}
        />
      </List.Section>

      <List.Section title={tr("Timesheet (Pro)", "工时表（Pro）")}>
        <List.Item
          title={tr("Timesheet by Board & Task", "工时汇总（按看板 & 任务）")}
          icon={{ source: Icon.Clock, tintColor: Color.Blue }}
          accessories={[
            {
              tag: {
                value: formatMinutes(totalLoggedMinutes),
                color: Color.Blue,
              },
            },
          ]}
          detail={<List.Item.Detail markdown={timesheetTaskMd} />}
          actions={renderActions(timesheetTaskMd)}
        />

        <List.Item
          title={tr("Daily Time Breakdown", "工时明细（按天趋势）")}
          icon={{ source: Icon.Calendar, tintColor: Color.Green }}
          accessories={[
            {
              tag: tr(
                `${data?.timesheet?.length ?? 0} tasks`,
                `${data?.timesheet?.length ?? 0} 个任务`,
              ),
            },
          ]}
          detail={<List.Item.Detail markdown={timesheetDayMd} />}
          actions={renderActions(timesheetDayMd)}
        />
      </List.Section>

      <List.Section title={tr("Tasks & Activity", "任务与动态")}>
        <List.Item
          title={tr(
            "Tasks Breakdown (Labels / Assignees)",
            "任务分析（标签 / 负责人 / 完成）",
          )}
          icon={{ source: Icon.CheckList, tintColor: Color.Magenta }}
          detail={<List.Item.Detail markdown={tasksMd} />}
          actions={renderActions(tasksMd)}
        />

        <List.Item
          title={tr("Activity Report", "动态报表")}
          icon={{ source: Icon.LineChart, tintColor: Color.Yellow }}
          accessories={[
            {
              tag: tr(
                `${data?.activity?.recent?.length ?? 0} recent`,
                `${data?.activity?.recent?.length ?? 0} 条近期动态`,
              ),
            },
          ]}
          detail={<List.Item.Detail markdown={activityMd} />}
          actions={renderActions(activityMd)}
        />
      </List.Section>
    </List>
  );
}
