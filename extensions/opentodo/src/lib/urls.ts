export function getBaseWebUrl(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, "");
}

export function getTaskWebUrl(
  serverUrl: string,
  taskId: string,
  asTask = false,
): string {
  const base = `${getBaseWebUrl(serverUrl)}/task/${encodeURIComponent(taskId)}`;
  return asTask ? `${base}?as=task` : base;
}

export function getProjectWebUrl(serverUrl: string, projectId: string): string {
  return `${getBaseWebUrl(serverUrl)}/project/${encodeURIComponent(projectId)}`;
}

export function getNoteWebUrl(serverUrl: string, noteId: string): string {
  return `${getBaseWebUrl(serverUrl)}/notes/${encodeURIComponent(noteId)}`;
}

export function getPersonWebUrl(serverUrl: string, id?: string): string {
  const people = `${getBaseWebUrl(serverUrl)}/people`;
  return id ? `${people}/${encodeURIComponent(id)}` : people;
}

export function getDailyNoteWebUrl(serverUrl: string, ymd: string): string {
  return `${getBaseWebUrl(serverUrl)}/notes/day/${encodeURIComponent(ymd)}`;
}

export function getHabitWebUrl(serverUrl: string, habitId: string): string {
  return `${getBaseWebUrl(serverUrl)}/habits/${encodeURIComponent(habitId)}`;
}

export function getSavedViewWebUrl(serverUrl: string, viewId: string): string {
  return `${getBaseWebUrl(serverUrl)}/views/${encodeURIComponent(viewId)}`;
}

export function getLabelWebUrl(serverUrl: string, labelId: string): string {
  return `${getBaseWebUrl(serverUrl)}/label/${encodeURIComponent(labelId)}`;
}

export function getFocusWebUrl(serverUrl: string, taskId?: string): string {
  const base = getBaseWebUrl(serverUrl);
  return taskId
    ? `${base}/focus/${encodeURIComponent(taskId)}`
    : `${base}/focus`;
}

export function getRoutineWebUrl(serverUrl: string, ruleId?: string): string {
  const base = getBaseWebUrl(serverUrl);
  return ruleId
    ? `${base}/routines/${encodeURIComponent(ruleId)}`
    : `${base}/routines`;
}

export function getWorkspaceActivityWebUrl(
  serverUrl: string,
  workspaceId: string,
): string {
  return `${getBaseWebUrl(serverUrl)}/workspaces/${encodeURIComponent(workspaceId)}/activity`;
}

export function getBuiltInViewWebUrl(
  serverUrl: string,
  view:
    | "inbox"
    | "today"
    | "upcoming"
    | "someday"
    | "anytime"
    | "completed"
    | "trash"
    | "notes"
    | "habits"
    | "stats"
    | "review"
    | "settings/workspaces",
): string {
  return `${getBaseWebUrl(serverUrl)}/${view}`;
}
