import { showToast, Toast } from "@raycast/api";
import { runAppleScript as runBackgroundScript } from "@raycast/utils";
import { Project } from "./project";
import { Section, Task } from "./task";
import { runAppleScript } from "run-applescript";
import { convertMacTime2JSTime, getSectionNameByDate } from "../utils/date";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const supportsNLP = async () => {
  const appPath = await runAppleScript('POSIX path of (path to application "TickTick")');
  const { stdout } = await execFileAsync("/usr/bin/sdef", [appPath]);
  const addTaskCommand = stdout.match(/<command\b[^>]*\bname="add task"[^>]*>[\s\S]*?<\/command>/)?.[0];
  return /<parameter\b[^>]*\bname="nlp"[^>]*>/.test(addTaskCommand ?? "");
};

const taskObject2Task = (object: Record<string, unknown>): Task => {
  return {
    id: object.id as Task["id"],
    title: object.title as Task["title"],
    content: object.content as Task["content"],
    desc: object.desc as Task["desc"],
    priority: object.priority as Task["priority"],
    projectId: object.projectId as Task["projectId"],
    items: object.items as Task["items"],
    kind: object.kind as Task["kind"],
    tags: (object.tags || []) as Task["tags"],
    startDate: object.startDate as Task["startDate"],
    dueDate: object.dueDate as Task["dueDate"],
    isAllDay: object.isAllDay as Task["isAllDay"],
    isFloating: object.isFloating as Task["isFloating"],
    timeZone: object.timeZone as Task["timeZone"],
  };
};

const projectObject2Project = (object: Record<string, unknown>): Project => {
  return {
    id: object.id as string,
    name: object.name as string,
  };
};

const checkAppInstalled = async () => {
  try {
    const result = await runAppleScript(`
    exists application "TickTick"
    `);

    if (result === "false") {
      showToast(
        Toast.Style.Failure,
        "Application not found",
        "Please ensure that you have installed the TickTick macOS app or upgrade to the the latest version."
      );
      return false;
    }

    return true;
  } catch (error) {
    showToast(
      Toast.Style.Failure,
      "Application not found",
      "Please ensure that you have installed the TickTick macOS app or upgrade to the the latest version."
    );
    return false;
  }
};

const errorHandler = (err: unknown) => {
  console.log("parse error", err);
  showToast(
    Toast.Style.Failure,
    "Something went wrong",
    "Please ensure that you have installed the TickTick macOS app or upgrade to the the latest version."
  );
};

const parseDateList = (result: string): Section[] => {
  if (result === "missing value") return [];
  const sections: { id: string; date: number; tasks: Record<string, unknown>[] }[] = JSON.parse(result);
  return sections.map((section) => {
    const children = section.tasks.map(taskObject2Task);
    if (section.id === "note") return { id: "note", name: "Note", children };
    return {
      id: `date-${section.date}`,
      name: section.date === 0 ? "No Date" : getSectionNameByDate(new Date(convertMacTime2JSTime(section.date))),
      children,
    };
  });
};

const getDateListData = async (command: string): Promise<Section[]> => {
  const installed = await checkAppInstalled();
  if (!installed) return [];
  try {
    return parseDateList(await runAppleScript(command));
  } catch (e) {
    errorHandler(e);
    return [];
  }
};

const smartLists = {
  today: 'tell application "TickTick" to return today tasks from "raycast"',
  next7Days: 'tell application "TickTick" to return next7days tasks from "raycast"',
};

export const getToday = () => getDateListData(smartLists.today);
export const getNext7Days = () => getDateListData(smartLists.next7Days);

export class TickTickAccessError extends Error {}

export const getWidgetSections = async (list: keyof typeof smartLists) => {
  // Previews and automatic refreshes must not launch TickTick or prompt for Automation access.
  const status = await runBackgroundScript(
    `
      ObjC.import("CoreServices");
      ObjC.import("AppKit");
      ObjC.bindFunction("AEDeterminePermissionToAutomateTarget", ["int", ["void *", "unsigned int", "unsigned int", "bool"]]);
      const target = $.NSAppleEventDescriptor.descriptorWithBundleIdentifier("com.TickTick.task.mac");
      const anyEvent = 0x2a2a2a2a; // kAEWildCard
      $.AEDeterminePermissionToAutomateTarget(target.aeDesc, anyEvent, anyEvent, false);
    `,
    { language: "JavaScript" }
  );
  if (status === "-600") throw new TickTickAccessError("Open the TickTick Mac app");
  if (status === "-1743" || status === "-1744") {
    throw new TickTickAccessError("Open the list and allow Raycast to control TickTick");
  }
  if (status !== "0") throw new Error("Could not check TickTick access");

  return parseDateList(await runBackgroundScript(smartLists[list]));
};

export const getSearchByKeyword = async (keyword: string) => {
  const installed = await checkAppInstalled();
  if (!installed) return [];
  try {
    const result = (await runAppleScript(`
    set result to ""
    tell application "TickTick"
      set result to search tasks "${keyword}" from "raycast"
    end tell
    return result
  `)) as string;
    if (result === "missing value") {
      return [];
    }
    const parsedResult = JSON.parse(result);
    return parsedResult.map(taskObject2Task);
  } catch (e) {
    errorHandler(e);
    return [];
  }
};

export const getTasksByProjectId = async (id: string) => {
  return getDateListData(`
    set result to ""
    tell application "TickTick"
      tasks in "${id}" from "raycast"
    end tell
    return result
  `);
};

export const getProjects = async () => {
  const installed = await checkAppInstalled();
  if (!installed) return [];
  try {
    const result = (await runAppleScript(`
    set result to ""
    tell application "TickTick"
      set result to projects from "raycast"
    end tell
    return result
  `)) as string;
    if (result === "missing value") {
      return [];
    }

    const parsedResult = JSON.parse(result);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const projects: Project[] = parsedResult.map((project: any) => {
      return projectObject2Project(project);
    });
    return projects;
  } catch (e) {
    errorHandler(e);
    return [];
  }
};

export const addTask = async (data: {
  projectId: string;
  title: string;
  description: string;
  dueDate?: string;
  isAllDay?: boolean;
  priority?: string;
  nlp?: boolean;
}) => {
  const { projectId, title, description, dueDate, isAllDay, priority, nlp } = data;
  const installed = await checkAppInstalled();
  if (!installed) return undefined;

  try {
    const result = (await runAppleScript(`
    set result to ""
    tell application "TickTick"
      set result to add task to list "${projectId}" title "${title}" description "${description}"${
      dueDate ? ` due date "${dueDate}" is allday ${isAllDay}` : ""
    } ${priority ? ` priority "${priority}"` : ""}${nlp ? " nlp true" : ""} from "raycast"
    end tell
  `)) as string;
    if (result === "missing value") {
      return false;
    }
    if (result === "true") return true;
    return false;
  } catch (e) {
    errorHandler(e);
    return undefined;
  }
};

export const toggleTask = async (id: string) => {
  const installed = await checkAppInstalled();
  if (!installed) return false;

  try {
    const result = (await runAppleScript(`
    set result to ""
    tell application "TickTick"
      set result to toggle task "${id}" from "raycast"
    end tell
  `)) as string;
    if (result === "missing value") {
      return false;
    }
    if (result === "true") return true;
    return false;
  } catch (e) {
    errorHandler(e);
    return false;
  }
};
