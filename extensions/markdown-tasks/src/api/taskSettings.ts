import { getPreferenceValues } from "@raycast/api";
import { resolveTaskRoot, TaskRoot } from "./taskRoot";
import { parseCommaSeparatedValues } from "./string/string.service";
import { findProjects, ProjectQuery } from "./captureTask.service";
import { scanTasks } from "./tasks.service";
import { OpenWith, parseOpenWith } from "./opener";

/** Extension-level preferences shared by every command and widget. */
export interface TaskSettings {
  /** The tasks folder as set in preferences */
  folder: string;
  inboxNotePath: string;
  heading: string;
  position: "prepend" | "append";
  creationDate: boolean;
  query: ProjectQuery;
  /** Where new projects are created, relative to the tasks folder; "" for the top level */
  projectsFolder: string;
  excludedFolders: string[];
  openWith: OpenWith;
  /** Days until a new waiting task's follow-up; null for no default */
  waitingFollowUpDays: number | null;
}

function waitingDays(value: string): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function getTaskSettings(): TaskSettings {
  const p = getPreferenceValues<Record<string, string | boolean | undefined>>();
  const str = (key: string, fallback: string) => (typeof p[key] === "string" && p[key] ? (p[key] as string) : fallback);
  return {
    folder: str("tasksFolder", ""),
    inboxNotePath: str("inboxNotePath", "Inbox.md"),
    heading: str("taskHeading", "Tasks"),
    position: p.taskPosition === "append" ? "append" : "prepend",
    creationDate: p.taskCreationDate === true,
    query: { property: str("projectProperty", "type"), value: str("projectValue", "project") },
    projectsFolder: typeof p.projectsFolder === "string" ? p.projectsFolder.trim() : "Projects",
    excludedFolders: parseCommaSeparatedValues(str("excludedFolders", "")),
    openWith: parseOpenWith(p.openWith),
    waitingFollowUpDays: waitingDays(str("waitingFollowUp", "3")),
  };
}

export function getTaskRoot(settings: TaskSettings): Promise<TaskRoot> {
  return resolveTaskRoot(settings.folder);
}

export function loadProjects(root: TaskRoot, s: TaskSettings) {
  return findProjects(root.path, s.query, s.excludedFolders);
}

export function loadTasks(root: TaskRoot, s: TaskSettings) {
  return scanTasks(root.path, s.query, s.excludedFolders);
}
