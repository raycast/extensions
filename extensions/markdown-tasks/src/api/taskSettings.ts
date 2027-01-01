import { getPreferenceValues } from "@raycast/api";
import { resolveTaskRoot, TaskRoot } from "./taskRoot";
import { parseCommaSeparatedValues } from "./string/string.service";
import { findPlaces, ProjectQuery } from "./captureTask.service";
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
  /** Where area notes are created, relative to the tasks folder; "" for the top level */
  areasFolder: string;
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
    query: {
      property: p.projectProperty || "type",
      value: p.projectValue || "project",
      areaProperty: p.areaProperty?.trim() || "area",
      inbox: p.inboxNotePath || "Inbox.md",
    },
    projectsFolder: typeof p.projectsFolder === "string" ? p.projectsFolder.trim() : "Projects",
    areasFolder: typeof p.areasFolder === "string" ? p.areasFolder.trim() : "Areas",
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

/** Open projects and areas. */
export function loadPlaces(root: TaskRoot, s: TaskSettings) {
  return findPlaces(root.path, s.query, s.excludedFolders, s.areasFolder);
}

export async function loadProjects(root: TaskRoot, s: TaskSettings) {
  return (await loadPlaces(root, s)).projects;
}

export function loadTasks(root: TaskRoot, s: TaskSettings) {
  return scanTasks(root.path, s.query, s.excludedFolders);
}
