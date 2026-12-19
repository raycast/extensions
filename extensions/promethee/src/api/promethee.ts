import { PrometheeError } from "./errors";
import { McpClient } from "./mcp";
import {
  normalizeGuildReport,
  normalizeGuildSearch,
  normalizeGuildStandings,
  normalizeLeaderboard,
  normalizeProfile,
  normalizeProject,
  normalizeProjects,
  normalizeReport,
  normalizeSessions,
  normalizeTaskList,
  normalizeTaskMutation,
} from "./normalize";
import { disconnect, getAccessToken } from "./oauth";
import type {
  CreateTaskInput,
  FocusSession,
  GuildReport,
  GuildSearchResult,
  GuildStanding,
  HistoryWindow,
  Leaderboard,
  Profile,
  Project,
  Report,
  Task,
  TaskList,
  TaskQuery,
  UpdateTaskInput,
} from "./types";

let client: McpClient | undefined;
let token = "";

function mcp(): McpClient {
  client ??= new McpClient({
    getAccessToken: async () => {
      if (!token) token = await getAccessToken();
      return token;
    },
  });
  return client;
}

async function call<T>(name: string, args: Record<string, unknown>, map: (data: unknown) => T | undefined): Promise<T> {
  try {
    return await callOnce(name, args, map);
  } catch (error) {
    if (!(error instanceof PrometheeError) || error.kind !== "unauthenticated") throw error;
    token = await getAccessToken({ forceRefresh: true });
    client?.reset();
    return callOnce(name, args, map);
  }
}

async function callOnce<T>(
  name: string,
  args: Record<string, unknown>,
  map: (data: unknown) => T | undefined
): Promise<T> {
  const parsed = await mcp().callTool(name, args);
  const mapped = map(parsed.data);
  if (mapped === undefined) {
    throw new PrometheeError("malformed", "Promethee returned a response the extension could not read.", {
      detail: parsed.text,
    });
  }
  return mapped;
}

export async function connect(): Promise<void> {
  token = await getAccessToken({ interactive: true });
  client?.reset();
}

export async function disconnectAccount(): Promise<void> {
  token = "";
  client?.reset();
  client = undefined;
  await disconnect();
}

export async function fetchProfile(): Promise<Profile> {
  return call("me", {}, normalizeProfile);
}

export async function fetchTasks(query: TaskQuery): Promise<TaskList> {
  const tasks: Task[] = [];
  let cursor: string | undefined;
  let history: HistoryWindow = {};
  for (let page = 0; page < 5; page += 1) {
    const result = await call(
      "list_tasks",
      {
        status: query.status,
        scheduled_date: query.scheduled_date,
        priority_min: query.priority_min,
        limit: query.limit,
        cursor,
      },
      normalizeTaskList
    );
    tasks.push(...result.tasks);
    history = mergeHistory(history, result.history);
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return { tasks, history };
}

export async function fetchTask(taskId: string): Promise<Task> {
  const list = await call("get_task", { task_id: taskId }, normalizeTaskList);
  const task = list.tasks[0];
  if (!task) {
    throw new PrometheeError("malformed", "Promethee returned a response the extension could not read.");
  }
  return task;
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  let projectId = input.projectId;
  if (!projectId && input.newProjectName) {
    const project = await createProject(input.newProjectName, input.projectClientRequestId ?? input.clientRequestId);
    projectId = project.id;
  }
  const args: Record<string, unknown> = {
    text: input.text,
    client_request_id: input.clientRequestId,
  };
  if (projectId) args.project_id = projectId;
  if (input.scheduledDate) args.scheduled_date = input.scheduledDate;
  if (input.dueDate) args.due_date = input.dueDate;
  if (input.priority) args.priority = input.priority;
  const result = await call("create_task", args, (data) => {
    const mutation = normalizeTaskMutation(data);
    return mutation.task;
  });
  return result;
}

export async function createProject(name: string, clientRequestId: string): Promise<Project> {
  return call("create_project", { name, client_request_id: clientRequestId }, normalizeProject);
}

export async function updateTask(input: UpdateTaskInput): Promise<Task> {
  const args: Record<string, unknown> = { task_id: input.taskId };
  if (input.text) args.text = input.text;
  if (input.projectId) args.project_id = input.projectId;
  if (input.clearProject) args.clear_project = true;
  if (input.scheduledDate) args.scheduled_date = input.scheduledDate;
  if (input.clearScheduledDate) args.clear_scheduled_date = true;
  if (input.dueDate) args.due_date = input.dueDate;
  if (input.clearDueDate) args.clear_due_date = true;
  if (input.priority) args.priority = input.priority;
  if (input.clearPriority) args.clear_priority = true;
  return call("update_task", args, (data) => normalizeTaskMutation(data).task);
}

export async function setTaskCompleted(taskId: string, completed: boolean): Promise<Task> {
  return call(
    "complete_task",
    { task_id: taskId, completed },
    (data) => normalizeTaskMutation(data).task ?? normalizeTaskList(data)?.tasks[0]
  );
}

export async function fetchProjects(): Promise<Project[]> {
  return call("list_projects", {}, (data) => normalizeProjects(data) ?? []);
}

export async function fetchSessions(fromMs: number, toMs: number): Promise<FocusSession[]> {
  const result = await call("list_sessions", { from_ms: fromMs, to_ms: toMs, limit: 20 }, normalizeSessions);
  return result.sessions;
}

export async function fetchReport(fromMs: number, toMs: number): Promise<Report> {
  return call("get_report", { from_ms: fromMs, to_ms: toMs, group_by: "day" }, normalizeReport);
}

export async function addDailyNote(text: string, date: string, mode: "append" | "replace"): Promise<void> {
  await call("add_daily_note", { text, date, mode }, () => true);
}

export async function addSessionNote(sessionId: string, text: string): Promise<void> {
  await call("add_session_note", { session_id: sessionId, text }, () => true);
}

export async function fetchLeaderboard(period: Leaderboard["period"]): Promise<Leaderboard> {
  return call("leaderboard", { period, limit: 20 }, (data) => normalizeLeaderboard(data, period));
}

export async function fetchGuilds(): Promise<{ guilds: GuildStanding[]; history: HistoryWindow }> {
  return call("guild_standings", { period: "week" }, normalizeGuildStandings);
}

export async function fetchGuildReport(guildId: string): Promise<GuildReport> {
  return call("guild_report", { guild_id: guildId, unit: "week", count: 1 }, normalizeGuildReport);
}

export async function searchGuilds(query: string): Promise<GuildSearchResult[]> {
  return call("search_guilds", { query, limit: 20 }, (data) => normalizeGuildSearch(data) ?? []);
}

function mergeHistory(left: HistoryWindow, right: HistoryWindow): HistoryWindow {
  return {
    windowStartMs: right.windowStartMs ?? left.windowStartMs,
    lockedBeforeWindow: Boolean(left.lockedBeforeWindow || right.lockedBeforeWindow),
  };
}
