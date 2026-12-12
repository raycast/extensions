import { getPreferenceValues } from "@raycast/api";

const API_URL = "https://www.taskade.com/api/v1";
const APP_URL = "https://www.taskade.com";

const PROJECTS_PAGE_SIZE = 100;
// The API returns at most 1,000 tasks per page.
const TASKS_PAGE_SIZE = 1000;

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

// Loads every page, so that the dropdowns and the search filter see all projects.
// The API sends no "has more" field: a page shorter than the page size is the last one.
export async function getAllProjects(): Promise<Project[]> {
  const projects: Project[] = [];
  const seen = new Set<string>();
  let page = 1;
  let hasMore = true;
  while (hasMore) {
    const items = await getProjects(page);
    let added = 0;
    for (const project of items) {
      // The list is sorted by the last time you opened a project, so it can shift between two requests.
      if (!seen.has(project.id)) {
        seen.add(project.id);
        projects.push(project);
        added++;
      }
    }
    // A page with no new project also ends the loop, so that a repeated page cannot loop forever.
    hasMore = items.length >= PROJECTS_PAGE_SIZE && added > 0;
    page++;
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
  do {
    const result = await getTasks(projectId, after);
    tasks.push(...result.items.filter(isOpenTask));
    // The next cursor is the last task of the page. Stop at the end, or if the cursor does not move.
    after = result.hasMore && result.nextCursor && result.nextCursor !== after ? result.nextCursor : undefined;
  } while (after);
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
