import { getPreferenceValues } from "@raycast/api";

const API_URL = "https://www.taskade.com/api/v1";
const APP_URL = "https://www.taskade.com";

const PROJECTS_PAGE_SIZE = 100;
const MAX_PROJECT_PAGES = 10;
// The API returns at most 1,000 tasks per page.
const TASKS_PAGE_SIZE = 1000;
const MAX_TASK_PAGES = 10;

export type Project = {
  id: string;
  name?: string;
  icon?: { type: "emoji"; value: string } | null;
  completed?: boolean;
};

export type Task = {
  id: string;
  text?: string;
  parentId?: string;
  completed?: boolean;
};

type TasksPage = {
  items: Task[];
  hasMore: boolean;
  nextCursor: string | null;
};

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const { personalAccessToken } = getPreferenceValues<Preferences>();
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${personalAccessToken}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        "Taskade did not accept the token. Check the Personal Access Token in the extension preferences.",
      );
    }
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(error?.message || `Taskade returned ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function getProjects(page: number): Promise<Project[]> {
  const params = new URLSearchParams({ limit: String(PROJECTS_PAGE_SIZE), page: String(page) });
  const result = await request<{ items: Project[] }>(`/me/projects?${params}`);
  return result.items;
}

// Loads every page, so that the dropdowns and the search filter see all projects, up to MAX_PROJECT_PAGES.
export async function getAllProjects(): Promise<Project[]> {
  const projects: Project[] = [];
  for (let page = 1; page <= MAX_PROJECT_PAGES; page++) {
    const items = await getProjects(page);
    projects.push(...items);
    if (items.length < PROJECTS_PAGE_SIZE) {
      break;
    }
  }
  return projects;
}

export async function getTasks(projectId: string, after?: string): Promise<TasksPage> {
  const params = new URLSearchParams({ limit: String(TASKS_PAGE_SIZE) });
  if (after) {
    params.set("after", after);
  }
  return request<TasksPage>(`/projects/${encodeURIComponent(projectId)}/tasks?${params}`);
}

// Loads every page before it filters, so that a page of completed tasks never hides the open tasks after it.
export async function getOpenTasks(projectId: string): Promise<Task[]> {
  const tasks: Task[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_TASK_PAGES; page++) {
    const result = await getTasks(projectId, after);
    tasks.push(...result.items.filter(isOpenTask));
    if (!result.hasMore || !result.nextCursor) {
      break;
    }
    after = result.nextCursor;
  }
  return tasks;
}

export async function createTask(projectId: string, content: string): Promise<Task> {
  const result = await request<{ item: Task[] }>(`/projects/${encodeURIComponent(projectId)}/tasks/`, "POST", {
    tasks: [{ contentType: "text/plain", content, placement: "beforeend" }],
  });
  const task = result.item[0];
  if (!task) {
    throw new Error("Taskade did not return the new task");
  }
  return task;
}

export async function setTaskNote(projectId: string, taskId: string, note: string): Promise<void> {
  await request(`/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/note`, "PUT", {
    type: "text/plain",
    value: note,
  });
}

export async function completeTask(projectId: string, taskId: string): Promise<void> {
  await request(`/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/complete`, "POST");
}

// The list starts with the root node, which holds the project title and has no parent.
export function isOpenTask(task: Task): boolean {
  return Boolean(task.parentId) && !task.completed && Boolean(task.text?.trim());
}

export function projectTitle(project: Project): string {
  return project.name?.trim() || "Untitled";
}

export function projectUrl(projectId: string): string {
  return `${APP_URL}/d/${projectId}`;
}

export function taskUrl(projectId: string, taskId: string): string {
  return `${APP_URL}/d/${projectId}#node-${taskId}`;
}
