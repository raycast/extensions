export interface HistoryWindow {
  windowStartMs?: number;
  lockedBeforeWindow?: boolean;
}

export interface Task {
  id: string;
  text: string;
  completed: boolean;
  projectId?: string;
  projectName?: string;
  scheduledDate?: string;
  dueDate?: string;
  priority?: 1 | 2 | 3;
  recurrence?: unknown;
  streak?: number;
}

export interface TaskList {
  tasks: Task[];
  nextCursor?: string;
  history: HistoryWindow;
}

export interface Project {
  id: string;
  name: string;
  openCount?: number;
}

export interface FocusSession {
  id?: string;
  taskId?: string;
  taskText?: string;
  startedAtMs?: number;
  endedAtMs?: number;
  durationSeconds?: number;
  elapsedSeconds?: number;
  paused?: boolean;
  status?: string;
  xp?: number;
}

export interface TodaySummary {
  focusSeconds?: number;
  sessions?: number;
  completedTasks?: number;
}

export interface Profile {
  displayName?: string;
  handle?: string;
  level?: number;
  totalXp?: number;
  currentStreak?: number;
  bestStreak?: number;
  timezone?: string;
  session?: FocusSession;
  today: TodaySummary;
  history: HistoryWindow;
}

export interface ReportGroup {
  key: string;
  label: string;
  focusSeconds?: number;
  sessions?: number;
}

export interface Report {
  groups: ReportGroup[];
  history: HistoryWindow;
}

export interface LeaderboardEntry {
  rank?: number;
  displayName: string;
  score?: number;
  league?: string;
  isYou?: boolean;
}

export interface Leaderboard {
  period: "league" | "week" | "month";
  rank?: number;
  league?: string;
  score?: number;
  pointsToNext?: number;
  entries: LeaderboardEntry[];
  history: HistoryWindow;
  emptyReason?: string;
}

export interface GuildStanding {
  id: string;
  name: string;
  weeklyRank?: number;
  userRank?: number;
}

export interface GuildMember {
  rank?: number;
  name: string;
  focusSeconds?: number;
}

export interface GuildApp {
  name: string;
  seconds?: number;
}

export interface GuildReport {
  id?: string;
  name?: string;
  totalFocusSeconds?: number;
  activeMembers?: number;
  userRank?: number;
  trend?: string;
  members: GuildMember[];
  apps: GuildApp[];
  history: HistoryWindow;
}

export interface GuildSearchResult {
  id: string;
  name: string;
  description?: string;
  memberCount?: number;
  joinPolicy?: string;
}

export type TaskFilter = "open" | "completed" | "all" | "today" | "high";

export type TaskStatus = "open" | "completed" | "all";

export interface TaskQuery {
  status: TaskStatus;
  scheduled_date?: string;
  priority_min?: 1 | 2 | 3;
  limit: number;
}

export interface CreateTaskInput {
  text: string;
  projectId?: string;
  newProjectName?: string;
  scheduledDate?: string;
  dueDate?: string;
  priority?: 1 | 2 | 3;
  clientRequestId: string;
  projectClientRequestId?: string;
}

export interface UpdateTaskInput {
  taskId: string;
  text?: string;
  projectId?: string;
  clearProject?: boolean;
  scheduledDate?: string;
  clearScheduledDate?: boolean;
  dueDate?: string;
  clearDueDate?: boolean;
  priority?: 1 | 2 | 3;
  clearPriority?: boolean;
}
