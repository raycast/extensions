import { environment } from "@raycast/api";
import { getAccessToken } from "@raycast/utils";
import { oauthService, removeLocalTokens } from "./oauth";
import { apiUrl } from "./urls";

let reconnection: Promise<string> | undefined;
let reconnectedToken: string | undefined;

let backgroundToken: string | undefined;

export function setBackgroundToken(token: string) {
  backgroundToken = token;
}

function getCurrentToken() {
  return reconnectedToken ?? backgroundToken ?? getAccessToken().token;
}

async function request<ResponseBody>(
  path: string,
  options?: {
    body?: object;
    isRetry?: boolean;
    method?: "DELETE" | "GET" | "PATCH" | "POST";
    query?: TasksQuery;
  },
): Promise<ResponseBody> {
  const token = reconnection ? await reconnection : getCurrentToken();
  const url = new URL(`${apiUrl}${path}`);

  for (const [key, value] of Object.entries(options?.query ?? {})) {
    url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    body: options?.body ? JSON.stringify(options.body) : undefined,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    method: options?.method ?? "GET",
  }).catch(() => {
    throw new Error("Resilience Club cannot be reached. Check your connection and try again.");
  });

  if (response.status === 401) {
    if (options?.isRetry || environment.entryPointMode === "menu-bar") {
      throw new Error("Your Resilience Club connection has ended. Open the command again to reconnect.");
    }

    if (token === getCurrentToken()) {
      reconnection ??= removeLocalTokens()
        .then(() => oauthService.authorize())
        .then((newToken) => (reconnectedToken = newToken))
        .finally(() => (reconnection = undefined));
    }

    await reconnection;

    return await request<ResponseBody>(path, { ...options, isRetry: true });
  }

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => undefined)) as { code?: string; message?: string } | undefined;

    throw new Error(errorBody?.message ?? errorBody?.code ?? `Request failed (${response.status})`);
  }

  return (await response.json()) as ResponseBody;
}

export async function revokeToken() {
  return await request<{ message: string }>("/auth/logout", { isRetry: true, method: "POST" });
}

export async function fetchUser() {
  return await request<User>("/user");
}

export async function fetchHabits() {
  return await request<Habit[]>("/habits");
}

export async function setHabitCompleted(habitId: number, dayKey: string, completed: boolean) {
  return await request<Habit>(`/habits/${habitId}/activities`, {
    body: {
      action: completed ? "create" : "remove",
      days: [dayKey],
    },
    method: "PATCH",
  });
}

export async function createHabit(body: HabitCreation) {
  return await request<Habit>("/habits", {
    body,
    method: "POST",
  });
}

export async function fetchTaskLists() {
  const taskLists = await request<TaskList[]>("/task-lists");

  return [...taskLists].sort((left, right) => left.order - right.order);
}

export async function fetchTasks(query: TasksQuery) {
  const page = await request<TasksPage>("/tasks", { query });

  return page.items;
}

export async function updateTask(taskId: number, body: TaskUpdate) {
  return await request<Task>(`/tasks/${taskId}`, {
    body,
    method: "PATCH",
  });
}

export async function createTask(body: TaskCreation) {
  return await request<Task>("/tasks", {
    body,
    method: "POST",
  });
}

export async function removeTask(taskId: number) {
  return await request<Task>(`/tasks/${taskId}`, {
    body: { action: "remove" },
    method: "DELETE",
  });
}
