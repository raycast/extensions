import { useEffect, useState } from "react";
import { createHash } from "crypto";
import {
  Action,
  ActionPanel,
  Cache,
  Clipboard,
  Color,
  environment,
  getPreferenceValues,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  ArcaData,
  fetchAssignedTasks,
  fetchTaskDescription,
  formatBucketDate,
  getTaskBucket,
  htmlToMarkdown,
  PRIORITY_COLOR,
  PRIORITY_ICON,
  Task,
  taskDueDateStr,
  taskRef,
  taskStartDateStr,
  STATUS_CATEGORY_COLOR,
  toDateStr,
} from "./shared";
import {
  filterTasksByWidgetFilter,
  getCachedWidgetFilter,
  loadWidgetFilter,
  subscribeWidgetFilter,
} from "./widget-filter";

// ── Caching ───────────────────────────────────────────────────────────────────

type CachedArcaData = {
  fetchedAt: number;
  me: ArcaData["me"];
  workspaces: ArcaData["workspaces"];
  tasks: Task[];
};

const CACHE_KEY_PREFIX = "widget-assigned-tasks-v1";
const CACHE_TTL_MS = 30_000;
const cache = new Cache();

function cacheKeyForApiKey(apiKey: string): string {
  const fingerprint = createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
  return `${CACHE_KEY_PREFIX}:${fingerprint}`;
}

/**
 * Widgets start fresh on every run. A short shared cache keeps Raycast from
 * fetching the same assigned tasks four times when several widgets start at once.
 */
export async function fetchAssignedTasksCached(apiKey: string): Promise<ArcaData> {
  const cacheKey = cacheKeyForApiKey(apiKey);
  const rawCached = cache.get(cacheKey);
  if (rawCached) {
    try {
      const cached = JSON.parse(rawCached) as CachedArcaData;
      if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return {
          me: cached.me,
          workspaces: cached.workspaces,
          slugMap: new Map(cached.workspaces.map((ws) => [ws.id, ws.slug])),
          tasks: cached.tasks,
        };
      }
    } catch {
      cache.remove(cacheKey);
    }
  }

  const data = await fetchAssignedTasks(apiKey);
  if (!data.failedWorkspaces?.length) {
    const cached: CachedArcaData = {
      fetchedAt: Date.now(),
      me: data.me,
      workspaces: data.workspaces,
      tasks: data.tasks,
    };
    cache.set(cacheKey, JSON.stringify(cached));
  }
  return data;
}

// ── Data hook ─────────────────────────────────────────────────────────────────

export function useArcaTasks() {
  const rawApiKey = getPreferenceValues<Preferences>().apiKey;
  const apiKey = rawApiKey?.trim() || undefined;
  const widgetName = environment.entryPointName;
  const [rawData, setRawData] = useState<ArcaData | null>(null);
  const [widgetFilter, setWidgetFilterState] = useState(() => getCachedWidgetFilter(apiKey, widgetName));
  const [taskError, setTaskError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [isFilterFailed, setIsFilterFailed] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [isFilterLoading, setIsFilterLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsFilterLoading(true);
    const applyFilter = (filter: ReturnType<typeof getCachedWidgetFilter>) => {
      if (!cancelled) setWidgetFilterState(filter);
    };

    if (!apiKey) {
      setIsFilterLoading(false);
      return;
    }

    loadWidgetFilter(apiKey, widgetName)
      .then((filter) => {
        if (!cancelled) {
          applyFilter(filter);
          setFilterError(null);
          setIsFilterFailed(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setFilterError(error instanceof Error ? error.message : "Could not read saved widget filters");
          setIsFilterFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setIsFilterLoading(false);
      });
    const unsubscribe = subscribeWidgetFilter(apiKey, widgetName, () => {
      applyFilter(getCachedWidgetFilter(apiKey, widgetName));
      setIsFilterFailed(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [apiKey, widgetName]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!apiKey) {
        if (!cancelled) {
          setTaskError("Add your Arca API key in the extension preferences.");
          setIsDataLoading(false);
        }
        return;
      }

      try {
        const result = await fetchAssignedTasksCached(apiKey);
        if (!cancelled) {
          setRawData(result);
          const failed = result.failedWorkspaces ?? [];
          setTaskError(failed.length > 0 ? `Couldn't load tasks from ${failed.join(", ")}` : null);
        }
      } catch (err) {
        if (!cancelled) setTaskError(err instanceof Error ? err.message : "Request failed");
      } finally {
        if (!cancelled) setIsDataLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  const data = rawData && !isFilterFailed ? filterTasksByWidgetFilter(rawData, widgetFilter) : null;

  return { apiKey, data, error: taskError ?? filterError, isLoading: isDataLoading || isFilterLoading };
}

// ── Task helpers ──────────────────────────────────────────────────────────────

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
};

export function priorityRank(task: Task): number {
  return PRIORITY_RANK[task.priority || "none"] ?? PRIORITY_RANK.none;
}

export function priorityIcon(task: Task): Image.ImageLike {
  const priority = task.priority || "none";
  return {
    source: PRIORITY_ICON[priority] ?? PRIORITY_ICON.none,
    tintColor: PRIORITY_COLOR[priority] ?? Color.SecondaryText,
  };
}

export function taskDateAccessory(task: Task, todayStr: string, tomorrowStr: string): Widget.Accessory | undefined {
  const dueStr = taskDueDateStr(task);
  const startStr = taskStartDateStr(task);
  const bucket = getTaskBucket(task, todayStr, tomorrowStr);

  if (bucket === "overdue" && dueStr) {
    const days = Math.max(
      1,
      Math.round((new Date(todayStr + "T00:00:00").getTime() - new Date(dueStr + "T00:00:00").getTime()) / 86_400_000),
    );
    return {
      text: { value: `-${days}d`, color: Color.Red },
      tooltip: `Overdue by ${days} day${days === 1 ? "" : "s"} — was due ${formatBucketDate(dueStr)}`,
    };
  }

  if (dueStr === todayStr) {
    return {
      text: { value: "Today", color: Color.Orange },
      tooltip: `Due ${formatBucketDate(dueStr)}`,
    };
  }

  if (startStr && startStr <= todayStr && (!dueStr || dueStr > todayStr)) {
    if (startStr === todayStr) {
      return {
        text: { value: "Today", color: Color.Orange },
        tooltip: dueStr
          ? `Starts ${formatBucketDate(startStr)} · due ${formatBucketDate(dueStr)}`
          : `Starts ${formatBucketDate(startStr)}`,
      };
    }
    return {
      text: "Started",
      tooltip: dueStr
        ? `Started ${formatBucketDate(startStr)} · due ${formatBucketDate(dueStr)}`
        : `Started ${formatBucketDate(startStr)}`,
    };
  }

  if (bucket === "tomorrow") {
    return {
      text: { value: "Tomorrow" },
      tooltip:
        dueStr === tomorrowStr ? `Due ${formatBucketDate(tomorrowStr)}` : `Starts ${formatBucketDate(tomorrowStr)}`,
    };
  }

  const dateStr = bucket !== "no_due_date" ? bucket : (dueStr ?? startStr);
  if (!dateStr) return undefined;
  const isDue = dueStr === dateStr;
  return {
    text: formatBucketDate(dateStr),
    tooltip: `${isDue ? "Due" : "Starts"} ${formatBucketDate(dateStr)}`,
  };
}

export function statusAccessory(task: Task): Widget.Accessory | undefined {
  if (!task.status) return undefined;
  return {
    text: {
      value: task.status.name,
      color: STATUS_CATEGORY_COLOR[task.status.category] ?? Color.SecondaryText,
    },
  };
}

export function errorAccessory(error: string | null): Widget.Accessory | undefined {
  if (!error) return undefined;
  return {
    icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
    tooltip: error,
  };
}

export function todayStrings() {
  const today = new Date();
  const todayStr = toDateStr(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const tomorrowStr = toDateStr(tomorrow);
  return { todayStr, tomorrowStr };
}

export function buildTaskPrompt(task: Task, slugMap: Map<number, string>, description: string): string {
  return `Start implementation of the following Arca task:\n\nTask ID: ${taskRef(task, slugMap)}\nTask Title: ${task.title}\n\nDescription:\n${description}`;
}

// ── Actions ───────────────────────────────────────────────────────────────────

async function launchArcaCommand(
  name: "planned" | "my-tasks" | "create-task",
  context?: { configureWidget?: boolean; widget?: string },
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Could not launch command" });
  }
}

export function ChooseWorkspacesAction() {
  return (
    <Action
      title="Choose Widget Filters…"
      icon={Icon.Building}
      onAction={() =>
        launchArcaCommand("my-tasks", {
          configureWidget: true,
          widget: environment.entryPointName,
        })
      }
    />
  );
}

export function TaskActionPanel({
  task,
  slugMap,
  apiKey,
  includeWidgetActions = false,
}: {
  task: Task;
  slugMap: Map<number, string>;
  apiKey?: string;
  includeWidgetActions?: boolean;
}) {
  return (
    <ActionPanel>
      <Action.OpenInBrowser title="Open in Arca" url={`https://web.getarca.app/task?id=${task.id}`} icon={Icon.Globe} />
      <Action.CopyToClipboard title="Copy ID" content={taskRef(task, slugMap)} icon={Icon.CopyClipboard} />
      <Action.CopyToClipboard title="Copy Title" content={task.title} icon={Icon.CopyClipboard} />
      <Action
        title="Copy as Prompt"
        icon={Icon.Clipboard}
        onAction={async () => {
          try {
            const html = apiKey ? await fetchTaskDescription(task.id, apiKey) : null;
            const description = html ? htmlToMarkdown(html) : "N/A";
            await Clipboard.copy(buildTaskPrompt(task, slugMap, description));
            await showToast({ style: Toast.Style.Success, title: "Copied prompt" });
          } catch {
            await showToast({ style: Toast.Style.Failure, title: "Failed to copy prompt" });
          }
        }}
      />
      {includeWidgetActions && (
        <>
          <ChooseWorkspacesAction />
          <Action title="Open Planned Tasks" icon={Icon.Calendar} onAction={() => launchArcaCommand("planned")} />
          <Action title="Open My Tasks" icon={Icon.List} onAction={() => launchArcaCommand("my-tasks")} />
          <Action title="Create Task" icon={Icon.Plus} onAction={() => launchArcaCommand("create-task")} />
        </>
      )}
    </ActionPanel>
  );
}

export function SetupActionPanel({ primary = "planned" }: { primary?: "planned" | "configure" }) {
  return (
    <ActionPanel>
      {primary === "configure" ? (
        <>
          <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action title="Open Planned Tasks" icon={Icon.Calendar} onAction={() => launchArcaCommand("planned")} />
        </>
      ) : (
        <>
          <Action title="Open Planned Tasks" icon={Icon.Calendar} onAction={() => launchArcaCommand("planned")} />
          <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </>
      )}
      <ChooseWorkspacesAction />
      <Action title="Open My Tasks" icon={Icon.List} onAction={() => launchArcaCommand("my-tasks")} />
      <Action title="Create Task" icon={Icon.Plus} onAction={() => launchArcaCommand("create-task")} />
    </ActionPanel>
  );
}

export function TaskListCardActions() {
  return (
    <ActionPanel>
      <Action title="Open Planned Tasks" icon={Icon.Calendar} onAction={() => launchArcaCommand("planned")} />
      <Action title="Open My Tasks" icon={Icon.List} onAction={() => launchArcaCommand("my-tasks")} />
      <Action title="Create Task" icon={Icon.Plus} onAction={() => launchArcaCommand("create-task")} />
      <ChooseWorkspacesAction />
      <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function MyTasksCardActions() {
  return (
    <ActionPanel>
      <Action title="Open My Tasks" icon={Icon.List} onAction={() => launchArcaCommand("my-tasks")} />
      <Action title="Create Task" icon={Icon.Plus} onAction={() => launchArcaCommand("create-task")} />
      <Action title="Open Planned Tasks" icon={Icon.Calendar} onAction={() => launchArcaCommand("planned")} />
      <ChooseWorkspacesAction />
      <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function itemActionLaunch(name: "planned" | "my-tasks") {
  return (
    <ActionPanel>
      <Action
        title={name === "planned" ? "Open Planned Tasks" : "Open My Tasks"}
        icon={name === "planned" ? Icon.Calendar : Icon.List}
        onAction={() => launchArcaCommand(name)}
      />
    </ActionPanel>
  );
}

export function errorSubtitle(error: string | null): string {
  return error ?? "Something went wrong";
}
