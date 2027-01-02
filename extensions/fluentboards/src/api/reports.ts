import { buildQuery, fbRequest } from "./client";

export interface ReportParams {
  board_id?: number;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
}

export interface KeyValueItem {
  key: string;
  label: string;
  value: number;
}

export interface OverviewReport {
  stats: {
    total: number;
    completed: number;
    overdue: number;
    activeMembers: number;
    estimatedTime: string;
  };
  tasksByBoard: { id: number; title: string; total: number }[];
  priority: { total: number; items: KeyValueItem[] };
  completion: KeyValueItem[];
  dueDate: KeyValueItem[];
  assigneeWorkload: {
    id: number;
    name: string;
    open: number;
    completed: number;
    overdue: number;
    estimated: string;
    workload: number;
  }[];
}

export interface TasksReport {
  byStage: {
    id?: number;
    title?: string;
    label?: string;
    total?: number;
    value?: number;
  }[];
  byAssignee: { id: number; name: string; completed: number; total: number }[];
  byLabel: { id: number; title: string; total: number; color?: string }[];
  priority: { total: number; items: KeyValueItem[] };
  recentlyCompleted: {
    id: number;
    title: string;
    boardId: number;
    board: string;
    stage?: string;
    priority?: string;
    assignee?: string;
    estimated?: string;
  }[];
}

export interface ActivityReport {
  stats: {
    tasksCreated: number;
    stageChanged: number;
    commentsAdded: number;
    subtasksCreated: number;
    attachmentsAdded: number;
  };
  byUser: { id: number; name: string; count: number }[];
  byType: KeyValueItem[];
  recent: {
    id: number;
    taskId: number;
    boardId: number;
    actor: string;
    action: string;
    subject: string;
    date: string;
  }[];
}

export interface TimesheetEntry {
  id: number;
  billable_minutes: number;
  working_minutes?: number;
  completed_at: string;
  message?: string | null;
  user?: { ID: number; name: string };
}

export interface TimesheetTask {
  id: number;
  title: string;
  board: { id: number; title: string };
  total: number;
  times: TimesheetEntry[];
}

export async function getOverviewReport(p: ReportParams) {
  const res = await fbRequest<{ report: OverviewReport }>(
    `/reports/overview${buildQuery({ ...p })}`,
  );
  return res.report;
}

export async function getTasksReport(p: ReportParams) {
  const res = await fbRequest<{ report: TasksReport }>(
    `/reports/tasks${buildQuery({ ...p })}`,
  );
  return res.report;
}

export async function getActivityReport(p: ReportParams) {
  const res = await fbRequest<{ report: ActivityReport }>(
    `/reports/activity${buildQuery({ ...p })}`,
  );
  return res.report;
}

export async function getTimesheetReport(
  p: ReportParams,
): Promise<TimesheetTask[]> {
  const res = await fbRequest<{ timings?: TimesheetTask[] }>(
    `/reports/timesheet${buildQuery({ ...p })}`,
  );
  return res.timings ?? [];
}
