import { getPreferenceValues } from "@raycast/api";
import { resolveTaskRoot, TaskRoot } from "./taskRoot";
import { parseCommaSeparatedValues } from "./string/string.service";
import { findProjects, ProjectQuery } from "./captureTask.service";
import { scanTasks } from "./tasks.service";
import { OpenWith, parseOpenWith } from "./opener";
import { DateFormat, setDateFormat } from "./dateMarkers";
import { setTaskTag } from "./taskTag";
import { PriorityFormat, setPriorityFormat } from "./priority";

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
  /** How new dates are written; both formats are always read */
  dateFormat: DateFormat;
  /** When set, only checkboxes with this tag are tasks */
  taskTag: string;
  /** How new priorities are written; every format is always read */
  priorityFormat: PriorityFormat;
}

function waitingDays(value: string): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function getTaskSettings(): TaskSettings {
  const p = getPreferenceValues<Preferences>();
  const dateFormat: DateFormat = p.dateFormat === "dataview" ? "dataview" : "emoji";
  setDateFormat(dateFormat);
  const priorityFormat: PriorityFormat =
    p.priorityFormat === "dataview" || p.priorityFormat === "todotxt" ? p.priorityFormat : "emoji";
  setPriorityFormat(priorityFormat);
  setTaskTag(p.taskTag ?? "", p.hideTaskTag === true);
  return {
    folder: p.tasksFolder || "",
    inboxNotePath: p.inboxNotePath || "Inbox.md",
    heading: p.taskHeading || "Tasks",
    position: p.taskPosition === "append" ? "append" : "prepend",
    creationDate: p.taskCreationDate === true,
    query: { property: p.projectProperty || "type", value: p.projectValue || "project" },
    projectsFolder: typeof p.projectsFolder === "string" ? p.projectsFolder.trim() : "Projects",
    excludedFolders: parseCommaSeparatedValues(p.excludedFolders ?? ""),
    openWith: parseOpenWith(p.openWith),
    waitingFollowUpDays: waitingDays(p.waitingFollowUp || "3"),
    dateFormat,
    taskTag: (p.taskTag ?? "").trim(),
    priorityFormat,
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
