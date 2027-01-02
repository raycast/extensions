import { buildQuery, fbRequest } from "./client";
import { tr } from "../utils/i18n";
import { Task } from "./types";

export type DashboardCategory =
  | "due_today"
  | "assigned"
  | "upcoming"
  | "overdue"
  | "mentioned"
  | "completed"
  | "others";

export const DASHBOARD_CATEGORY_DEFS: {
  key: DashboardCategory;
  en: string;
  zh: string;
}[] = [
  { key: "due_today", en: "Due Today", zh: "今日到期" },
  { key: "assigned", en: "Assigned to Me", zh: "分配给我" },
  { key: "upcoming", en: "Upcoming", zh: "即将到期" },
  { key: "overdue", en: "Overdue", zh: "已逾期" },
  { key: "mentioned", en: "Mentioned", zh: "提及我" },
  { key: "completed", en: "Completed", zh: "已完成" },
  { key: "others", en: "Others", zh: "其他" },
];

export function getDashboardCategories(): {
  key: DashboardCategory;
  label: string;
}[] {
  return DASHBOARD_CATEGORY_DEFS.map((c) => ({
    key: c.key,
    label: tr(c.en, c.zh),
  }));
}

export interface DashboardData {
  data: Partial<Record<DashboardCategory, Task[]>>;
  counts: Partial<
    Record<DashboardCategory | "all_boards" | "all_tasks", number>
  >;
}

export async function getDashboardTasks(): Promise<DashboardData> {
  const res = await fbRequest<Partial<DashboardData>>(`/tasks/top-in-boards`);
  return { data: res.data ?? {}, counts: res.counts ?? {} };
}

export interface SearchTask extends Task {
  is_overdue?: boolean;
}

export interface TaskSearchOptions {
  q?: string;
  statuses?: string; // open, done, overdue (comma separated)
  assignees?: string; // "me" or ids
  board_ids?: string;
  page?: number;
}

export async function searchTasks(
  opts: TaskSearchOptions,
): Promise<{ tasks: SearchTask[]; hasMore: boolean }> {
  const res = await fbRequest<{
    tasks?: { data?: SearchTask[]; has_more?: boolean };
  }>(
    `/global-search${buildQuery({
      type: "tasks",
      q: opts.q?.trim(),
      statuses: opts.statuses,
      assignees: opts.assignees,
      board_ids: opts.board_ids,
      page: opts.page ?? 1,
    })}`,
  );
  return {
    tasks: res.tasks?.data ?? [],
    hasMore: Boolean(res.tasks?.has_more),
  };
}
