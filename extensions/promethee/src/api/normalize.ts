import { readHistory } from "./parse";
import { asRecord, firstArrayDeep, firstBoolean, firstNumber, firstString } from "./objects";
import type {
  FocusSession,
  GuildApp,
  GuildMember,
  GuildReport,
  GuildSearchResult,
  GuildStanding,
  HistoryWindow,
  Leaderboard,
  Profile,
  Project,
  Report,
  ReportGroup,
  Task,
  TaskList,
  TodaySummary,
} from "./types";

export function normalizeTask(input: unknown): Task | undefined {
  const record = asRecord(input);
  if (!record) return undefined;
  const nested = asRecord(record.task) ?? asRecord(record.item);
  const source = nested ?? record;
  const id = firstString(source, ["id", "task_id", "taskId"]) ?? "";
  const text = firstString(source, ["text", "title", "name"]) ?? "";
  if (!id && !text) return undefined;
  const project = asRecord(source.project);
  const priority = normalizePriority(firstNumber(source, ["priority"]));
  const completedFlag = firstBoolean(source, ["completed", "is_completed", "isCompleted"]);
  const completed = completedFlag ?? firstString(source, ["status"]) === "completed";
  return {
    id,
    text,
    completed,
    projectId: firstString(project, ["id", "project_id"]) ?? firstString(source, ["project_id", "projectId"]),
    projectName: firstString(project, ["name", "title"]) ?? firstString(source, ["project_name", "projectName"]),
    scheduledDate: dateField(source, ["scheduled_date", "scheduledDate", "scheduled"]),
    dueDate: dateField(source, ["due_date", "dueDate", "deadline"]),
    priority,
    recurrence: source.recurrence ?? source.repeat ?? null,
    streak: firstNumber(source, ["streak", "current_streak"]),
  };
}

export function normalizeTaskList(data: unknown): TaskList | undefined {
  if (Array.isArray(data)) {
    return { tasks: data.map(normalizeTask).filter((task): task is Task => !!task), history: {} };
  }
  const record = asRecord(data);
  if (!record) return undefined;
  if (hasWrongType(record, ["tasks", "items"])) return undefined;
  const list = firstArrayDeep(data, ["tasks", "items"]);
  if (!list) {
    const single = normalizeTask(record.task ?? record);
    if (single && (record.task || record.id || record.task_id)) {
      return { tasks: [single], history: readHistory(record), nextCursor: cursorOf(record) };
    }
    return undefined;
  }
  return {
    tasks: list.map(normalizeTask).filter((task): task is Task => !!task),
    nextCursor: cursorOf(record),
    history: readHistory(record),
  };
}

export function normalizeTaskMutation(data: unknown): { task?: Task; created?: boolean } {
  const record = asRecord(data);
  const task = normalizeTask(record?.task ?? data);
  if (!record) return { task };
  const created =
    typeof record.created === "boolean"
      ? record.created
      : typeof record.already_existed === "boolean"
        ? !record.already_existed
        : undefined;
  return { task, created };
}

export function normalizeProject(data: unknown): Project | undefined {
  const record = asRecord(data);
  const source = asRecord(record?.project) ?? record;
  if (!source) return undefined;
  const id = firstString(source, ["id", "project_id"]);
  const name = firstString(source, ["name", "title"]);
  if (!id || !name) return undefined;
  return { id, name, openCount: firstNumber(source, ["open_task_count", "open_count", "openCount"]) };
}

export function normalizeProjects(data: unknown): Project[] | undefined {
  const list = firstArrayDeep(data, ["projects", "items"]);
  if (!list) return Array.isArray(data) ? [] : undefined;
  return list.map(normalizeProject).filter((project): project is Project => !!project);
}

export function normalizeProfile(data: unknown): Profile | undefined {
  const record = asRecord(data);
  if (!record) return undefined;
  const source = asRecord(record.me) ?? asRecord(record.profile) ?? record;
  const todayRecord = asRecord(source.today) ?? asRecord(source.today_summary) ?? asRecord(source.todaySummary);
  const today: TodaySummary = {
    focusSeconds: firstNumber(todayRecord, ["focus_seconds", "focusSeconds", "focus", "seconds"]),
    sessions: firstNumber(todayRecord, ["sessions", "session_count", "sessionCount"]),
    completedTasks: firstNumber(todayRecord, ["completed_tasks", "completedTasks", "tasks_completed"]),
  };
  const sessionValue = source.session ?? source.current_session ?? source.running_session;
  return {
    displayName: firstString(source, ["display_name", "displayName", "name"]),
    handle: firstString(source, ["handle", "username"]),
    level: firstNumber(source, ["level"]),
    totalXp: firstNumber(source, ["total_xp", "totalXp", "xp"]),
    currentStreak: firstNumber(source, ["current_streak", "currentStreak", "streak"]),
    bestStreak: firstNumber(source, ["best_streak", "bestStreak", "longest_streak", "longestStreak"]),
    timezone: firstString(source, ["timezone", "time_zone", "tz"]),
    session: sessionValue == null ? undefined : normalizeSession(sessionValue),
    today,
    history: readHistory(source),
  };
}

export function normalizeSession(input: unknown): FocusSession | undefined {
  const record = asRecord(input);
  if (!record) return undefined;
  const task = asRecord(record.task);
  const session: FocusSession = {
    id: firstString(record, ["id", "session_id", "sessionId"]),
    taskId: firstString(record, ["task_id", "taskId"]) ?? firstString(task, ["id"]),
    taskText: firstString(record, ["task_text", "taskText", "title"]) ?? firstString(task, ["text", "title", "name"]),
    startedAtMs: firstNumber(record, ["started_at_ms", "startedAtMs", "start_ms", "started_at"]),
    endedAtMs: firstNumber(record, ["ended_at_ms", "endedAtMs", "end_ms", "ended_at"]),
    durationSeconds: firstNumber(record, ["duration_seconds", "durationSeconds", "duration"]),
    elapsedSeconds: firstNumber(record, ["elapsed_seconds", "elapsedSeconds", "elapsed"]),
    paused: firstBoolean(record, ["paused", "is_paused", "isPaused"]),
    status: firstString(record, ["status"]),
    xp: firstNumber(record, ["xp", "xp_awarded"]),
  };
  if (!session.id && !session.taskText && session.elapsedSeconds == null && session.startedAtMs == null)
    return undefined;
  return session;
}

export function normalizeSessions(
  data: unknown
): { sessions: FocusSession[]; nextCursor?: string; history: HistoryWindow } | undefined {
  const list = firstArrayDeep(data, ["sessions", "items"]);
  if (!list) return undefined;
  return {
    sessions: list.map(normalizeSession).filter((session): session is FocusSession => !!session),
    nextCursor: cursorOf(asRecord(data)),
    history: readHistory(data),
  };
}

export function normalizeReport(data: unknown): Report | undefined {
  const list = firstArrayDeep(data, ["groups", "days", "buckets", "series", "report"]);
  if (!list) return undefined;
  const groups = list
    .map((item, index): ReportGroup | undefined => {
      const record = asRecord(item);
      if (!record) return undefined;
      const key = firstString(record, ["key", "date", "day", "week", "task_id", "id"]) ?? `item-${index + 1}`;
      const label = firstString(record, ["label", "task_text", "task", "name", "title", "date", "key", "day"]) ?? key;
      return {
        key,
        label,
        focusSeconds: firstNumber(record, ["focus_seconds", "focusSeconds", "seconds", "duration_seconds", "focus"]),
        sessions: firstNumber(record, ["sessions", "session_count", "count"]),
      };
    })
    .filter((group): group is ReportGroup => !!group);
  return { groups, history: readHistory(data) };
}

export function normalizeLeaderboard(data: unknown, period: Leaderboard["period"]): Leaderboard | undefined {
  const record = asRecord(data);
  if (!record) return undefined;
  const me = asRecord(record.me) ?? asRecord(record.user) ?? asRecord(record.self);
  const entriesSource = firstArrayDeep(data, [
    "window",
    "standings",
    "entries",
    "top",
    "leaderboard",
    "neighbours",
    "neighbors",
  ]);
  const entries = (entriesSource ?? [])
    .map((item) => normalizeLeaderboardEntry(item))
    .filter((entry): entry is Leaderboard["entries"][number] => !!entry);
  const you = me ? normalizeLeaderboardEntry({ ...me, is_you: true }) : undefined;
  if (!me && !entriesSource) return undefined;
  return {
    period,
    rank: you?.rank,
    league: you?.league ?? firstString(me, ["tier", "league", "league_name"]),
    score: you?.score,
    pointsToNext: firstNumber(me, [
      "points_to_next",
      "pointsToNext",
      "points_to_next_league",
      "points_to_next_tier",
      "to_next",
      "distance_to_next",
    ]),
    entries: you && !entries.some((entry) => entry.isYou) ? [you, ...entries] : entries,
    history: readHistory(record),
    emptyReason: me == null && period === "league" ? "You are not on the league ladder yet." : undefined,
  };
}

export function normalizeGuildStandings(
  data: unknown
): { guilds: GuildStanding[]; history: HistoryWindow } | undefined {
  const list = firstArrayDeep(data, ["guilds", "standings", "items"]);
  if (!list) {
    const single = normalizeGuildStanding(data);
    if (!single) return undefined;
    return { guilds: [single], history: readHistory(data) };
  }
  return {
    guilds: list.map(normalizeGuildStanding).filter((guild): guild is GuildStanding => !!guild),
    history: readHistory(data),
  };
}

export function normalizeGuildReport(data: unknown): GuildReport | undefined {
  const record = asRecord(data);
  if (!record) return undefined;
  const source = asRecord(record.report) ?? record;
  const members = (firstArrayDeep(source, ["top_members", "members"]) ?? [])
    .map((item): GuildMember | undefined => {
      const member = asRecord(item);
      if (!member) return undefined;
      const name = firstString(member, ["name", "display_name", "displayName", "handle"]);
      if (!name) return undefined;
      return {
        rank: firstNumber(member, ["rank", "place"]),
        name,
        focusSeconds: firstNumber(member, ["focus_seconds", "focusSeconds", "seconds", "focus"]),
      };
    })
    .filter((member): member is GuildMember => !!member);
  const apps = (firstArrayDeep(source, ["top_apps", "apps"]) ?? [])
    .map((item): GuildApp | undefined => {
      const app = asRecord(item);
      if (!app) return undefined;
      const name = firstString(app, ["name", "app", "title"]);
      if (!name) return undefined;
      return { name, seconds: firstNumber(app, ["seconds", "focus_seconds", "duration_seconds"]) };
    })
    .filter((app): app is GuildApp => !!app);
  if (
    !firstString(source, ["name", "guild_name"]) &&
    !members.length &&
    !firstNumber(source, ["total_focus_seconds", "total_focus"])
  ) {
    return undefined;
  }
  return {
    id: firstString(source, ["guild_id", "id"]),
    name: firstString(source, ["name", "guild_name"]),
    totalFocusSeconds: firstNumber(source, [
      "total_focus_seconds",
      "totalFocusSeconds",
      "total_focus",
      "focus_seconds",
    ]),
    activeMembers: firstNumber(source, ["active_members", "activeMembers"]),
    userRank: firstNumber(source, ["user_rank", "my_rank", "member_rank"]),
    trend: firstString(source, ["trend"]),
    members,
    apps,
    history: readHistory(source),
  };
}

export function normalizeGuildSearch(data: unknown): GuildSearchResult[] | undefined {
  const list = firstArrayDeep(data, ["guilds", "results", "items"]);
  if (!list) return undefined;
  return list
    .map((item): GuildSearchResult | undefined => {
      const record = asRecord(item);
      if (!record) return undefined;
      const id = firstString(record, ["id", "guild_id"]);
      const name = firstString(record, ["name", "title"]);
      if (!id || !name) return undefined;
      return {
        id,
        name,
        description: firstString(record, ["description"]),
        memberCount: firstNumber(record, ["members", "member_count", "size"]),
        joinPolicy: firstString(record, ["join_policy", "joinPolicy"]),
      };
    })
    .filter((guild): guild is GuildSearchResult => !!guild);
}

function normalizeGuildStanding(input: unknown): GuildStanding | undefined {
  const record = asRecord(input);
  if (!record) return undefined;
  const guild = asRecord(record.guild) ?? record;
  const id = firstString(guild, ["guild_id", "id"]);
  const name = firstString(guild, ["name", "guild_name", "title"]);
  if (!id || !name) return undefined;
  return {
    id,
    name,
    weeklyRank:
      firstNumber(record, ["weekly_rank", "guild_rank", "board_rank"]) ?? firstNumber(guild, ["weekly_rank", "rank"]),
    userRank:
      firstNumber(record, ["user_rank", "member_rank", "my_rank"]) ?? firstNumber(guild, ["user_rank", "member_rank"]),
  };
}

function normalizeLeaderboardEntry(input: unknown): Leaderboard["entries"][number] | undefined {
  const record = asRecord(input);
  if (!record) return undefined;
  const displayName = firstString(record, ["display_name", "displayName", "name", "handle"]) ?? "You";
  return {
    rank: firstNumber(record, ["rank", "place", "position"]),
    displayName,
    score: firstNumber(record, ["score", "xp", "points", "focus"]),
    league: firstString(record, ["tier", "league", "league_name"]),
    isYou: firstBoolean(record, ["is_you", "isYou", "you"]) ?? false,
  };
}

function normalizePriority(value: number | undefined): 1 | 2 | 3 | undefined {
  if (value === 1 || value === 2 || value === 3) return value;
  return undefined;
}

function dateField(record: Record<string, unknown>, keys: string[]): string | undefined {
  const value = firstString(record, keys);
  if (!value) return undefined;
  const match = value.match(/\d{4}-\d{2}-\d{2}/);
  return match?.[0];
}

function cursorOf(record: Record<string, unknown> | undefined): string | undefined {
  const cursor = firstString(record, ["next_cursor", "nextCursor"]);
  return cursor || undefined;
}

function hasWrongType(record: Record<string, unknown>, keys: string[]): boolean {
  return keys.some((key) => key in record && !Array.isArray(record[key]) && record[key] != null);
}
