import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { createDeeplink, showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import type { Task } from "./api/types";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { TaskForm } from "./components/TaskForm";
import { TaskListItem } from "./components/TaskListItem";
import { WorkBlockAgenda } from "./components/WorkBlocks";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useTaskLists } from "./hooks/useTaskLists";
import { useFocusedTaskId, useWorkspaceSelection } from "./hooks/useWorkspace";
import { clearLegacyCaches } from "./lib/cache";
import {
  addDaysYmd,
  formatDueLabel,
  formatDurationMinutes,
  formatSectorLabel,
  getEffectiveDayPart,
  getLocalToday,
  isSectorCarriedOver,
  isTaskCompletedToday,
  isTaskInToday,
  isTaskOverdue,
  isTaskSomeday,
  isTaskUpcoming,
} from "./lib/dates";
import { requireWritableText, safeText } from "./lib/e2ee";
import { projectListTasks } from "./lib/task-lists";
import {
  commandShortcut,
  shortcutLabels,
  getProjectIcon,
  resolveColor,
} from "./lib/ui";
import {
  computeUrgencyScore,
  isTaskAvailable,
  isTaskBlocked,
} from "./lib/urgency";
import {
  getBuiltInViewWebUrl,
  getProjectWebUrl,
  getSavedViewWebUrl,
} from "./lib/urls";
import {
  TaskPeriod,
  taskPeriodLabels,
  widgetPlans,
  widgetTasks,
} from "./lib/widgets";
import { taskPlans, plannedMinutes, type DayPlans } from "./lib/work-blocks";
import { ALL_WORKSPACES_ID, getWriteWorkspaceId } from "./lib/workspaces";

type BuiltInView =
  | "today"
  | "blocks"
  | "inbox"
  | "upcoming"
  | "anytime"
  | "someday"
  | "sectors"
  | "completed"
  | "trash";

type ViewId =
  | "widget"
  | BuiltInView
  | `project_${string}`
  | `label_${string}`
  | `view_${string}`;
type SortMode =
  "default" | "urgency" | "priority" | "due" | "deadline" | "estimate";

function CreateLabelForm({
  workspaceId,
  workspaces,
  onCreated,
}: {
  workspaceId: string;
  workspaces: { id: string; name: string; default?: boolean }[];
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#2563eb");

  async function handleSubmit() {
    if (!name.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Label name is required",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      const ws = workspaces.find((w) => w.id === workspaceId);
      const writeWsId = getWriteWorkspaceId(ws, {
        isScopedToken: client.isWorkspaceScopedToken,
      });
      requireWritableText(await client.getMe());
      await client.createLabel({
        name: name.trim(),
        color,
        ...(writeWsId ? { workspace_id: writeWsId } : {}),
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Created label @${safeText(name.trim())}`,
        message: safeText(ws?.name),
      });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to create label" });
    }
  }

  return (
    <Form
      navigationTitle="Create Label"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Label"
            icon={Icon.Tag}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Label Name"
        placeholder="e.g. urgent, errands, waiting"
        value={name}
        onChange={setName}
        autoFocus
      />
      <Form.Dropdown id="color" title="Color" value={color} onChange={setColor}>
        <Form.Dropdown.Item value="#2563eb" title="Blue" />
        <Form.Dropdown.Item value="#059669" title="Emerald" />
        <Form.Dropdown.Item value="#7c3aed" title="Purple" />
        <Form.Dropdown.Item value="#ea580c" title="Orange" />
        <Form.Dropdown.Item value="#dc2626" title="Red" />
        <Form.Dropdown.Item value="#475569" title="Slate" />
      </Form.Dropdown>
    </Form>
  );
}

function CreateSavedViewForm({
  workspaceId,
  workspaces,
  onCreated,
}: {
  workspaceId: string;
  workspaces: { id: string; name: string; default?: boolean }[];
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [query, setQuery] = useState("p1 & !blocked");

  async function handleSubmit() {
    if (!name.trim() || !query.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Name and filter query are required",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      const ws = workspaces.find((w) => w.id === workspaceId);
      const writeWsId = getWriteWorkspaceId(ws, {
        isScopedToken: client.isWorkspaceScopedToken,
      });
      requireWritableText(await client.getMe());
      await client.createView({
        name: name.trim(),
        query: query.trim(),
        kind: "list",
        ...(writeWsId ? { workspace_id: writeWsId } : {}),
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Saved view "${safeText(name.trim())}" created`,
        message: safeText(ws?.name),
      });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to create saved view" });
    }
  }

  return (
    <Form
      navigationTitle="Create Saved View"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Saved View"
            icon={Icon.Filter}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="View Name"
        placeholder="e.g. Deep Work High Priority"
        value={name}
        onChange={setName}
        autoFocus
      />
      <Form.TextField
        id="query"
        title="Filter Query"
        placeholder="e.g. (p1 | p2) & energy: deep & available"
        value={query}
        onChange={setQuery}
      />
      <Form.Description text="OpenTodo evaluates the filter in the selected workspace. Try p1 & available or overdue | @urgent." />
    </Form>
  );
}

function LogWinForm({
  workspaceId,
  workspaces,
  onLogged,
}: {
  workspaceId: string;
  workspaces: { id: string; name: string; default?: boolean }[];
  onLogged: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Title is required",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      const ws = workspaces.find((w) => w.id === workspaceId);
      const writeWsId = getWriteWorkspaceId(ws, {
        isScopedToken: client.isWorkspaceScopedToken,
      });
      requireWritableText(await client.getMe());
      await client.createTask({
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(writeWsId ? { workspace_id: writeWsId } : {}),
        completed_at: Date.now(),
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Win logged to Done Today!",
      });
      await onLogged();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to log win" });
    }
  }

  return (
    <Form
      navigationTitle="Log a Win"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Log Completed Win"
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="What did you accomplish?"
        placeholder="Unplanned task you finished today…"
        value={title}
        onChange={setTitle}
        autoFocus
      />
      <Form.TextArea
        id="description"
        title="Notes (Optional)"
        placeholder="Optional notes about what you completed…"
        value={description}
        onChange={setDescription}
      />
    </Form>
  );
}

export default function MyTasksCommand({
  launchContext,
}: LaunchProps<{
  launchContext?: {
    view?: ViewId;
    workspaceId?: string;
    widget?: { workspaceId: string; projectId?: string; period: TaskPeriod };
  };
}>) {
  useEffect(clearLegacyCaches, []);
  const cmdPrefs = getPreferenceValues<Preferences.MyTasks>();
  const extPrefs = getExtensionPreferences();
  const [view, setView] = useState<ViewId>(
    launchContext?.view ?? cmdPrefs.defaultView ?? "today",
  );
  const [sortMode, setSortMode] = useState<SortMode>("default");
  const { focusedTaskId, onFocusChanged } = useFocusedTaskId();

  const includeDeleted = view === "trash";
  const widget = launchContext?.widget;
  const allowAll = view === "today" || view === "upcoming" || view === "widget";
  const workspace = useWorkspaceSelection({
    allowAll,
    overrideWorkspaceId:
      view === "widget"
        ? widget?.workspaceId
        : view.startsWith("view_") && view === launchContext?.view
          ? launchContext.workspaceId
          : undefined,
  });
  const core = useOpenTodoData({
    includeDeleted,
    workspace: workspace.selection,
  });
  const { data, isLoading, error, partitioner } = core;
  const workspaces = data?.workspaces ?? [];
  const wsState = workspace.resolve(workspaces);
  async function switchWorkspace(id: string) {
    await wsState.setActiveWorkspace(id);
    if (view === "widget" || view.startsWith("view_")) setView("today");
  }

  const today = getLocalToday();
  const activeWsId = wsState.selectedId;
  const strictWsId = wsState.isLoaded
    ? (wsState.activeWorkspace?.id ?? "")
    : "";

  const dayPlans = useMemo<DayPlans>(() => {
    if (
      !data?.capabilities?.blocks ||
      !partitioner ||
      (view !== "today" && view !== "upcoming" && view !== "widget")
    )
      return new Map();
    const tasks = partitioner.filterTasks(data.tasks, activeWsId);
    if (view === "widget" && widget)
      return widgetPlans(tasks, data.workspaces, widget.period, today);
    if (view === "upcoming")
      return taskPlans(
        tasks,
        data.workspaces,
        addDaysYmd(today, 1),
        addDaysYmd(today, 30),
      );
    return taskPlans(tasks, data.workspaces, today);
  }, [activeWsId, data, partitioner, today, view, widget]);

  const wsProjects = useMemo(() => {
    if (!strictWsId || !data || !partitioner) return [];
    return partitioner
      .filterProjects(data.projects, strictWsId)
      .filter((p) => !p.deleted_at && !p.archived)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [data, partitioner, strictWsId]);

  const wsLabels = useMemo(() => {
    if (!strictWsId || !data || !partitioner) return [];
    return partitioner
      .filterLabels(data.labels, strictWsId)
      .filter((l) => !l.deleted_at)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [data, partitioner, strictWsId]);

  const wsSavedViews = useMemo(() => {
    if (!strictWsId || !data || !partitioner) return [];
    return partitioner
      .filterViews(data.views, strictWsId)
      .filter((v) => !v.deleted_at && v.kind !== "dashboard")
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [data, partitioner, strictWsId]);

  const savedView = view.startsWith("view_")
    ? wsSavedViews.find((v) => view === `view_${v.id}`)
    : undefined;
  const {
    views,
    isLoading: viewsLoading,
    optimisticMutate,
    revalidate,
  } = useTaskLists(core, savedView ? [savedView.id] : []);
  const savedResult = savedView && views?.[savedView.id];
  const warnings = savedResult?.warnings.map((w) => safeText(w)).join(" · ");
  const missingView = view.startsWith("view_") && !savedView;
  const viewError =
    missingView && !core.isRefreshing && wsState.isLoaded
      ? "This saved list is unavailable in the selected workspace."
      : savedResult?.error;

  const sortTasks = useMemo(() => {
    return (list: Task[]): Task[] => {
      const copy = [...list];
      if (sortMode === "urgency") {
        return copy.sort((a, b) => {
          const sa =
            computeUrgencyScore(a, {
              today,
              runningTimerTaskId: data?.runningEntry?.taskId,
            })?.score ?? -999;
          const sb =
            computeUrgencyScore(b, {
              today,
              runningTimerTaskId: data?.runningEntry?.taskId,
            })?.score ?? -999;
          return sb - sa;
        });
      }
      if (sortMode === "priority") {
        return copy.sort(
          (a, b) =>
            (a.priority ?? 4) - (b.priority ?? 4) ||
            (a.position ?? 0) - (b.position ?? 0),
        );
      }
      if (sortMode === "due") {
        return copy.sort((a, b) =>
          (a.due?.date ?? "9999-99-99").localeCompare(
            b.due?.date ?? "9999-99-99",
          ),
        );
      }
      if (sortMode === "deadline") {
        return copy.sort((a, b) =>
          (a.deadline ?? "9999-99-99").localeCompare(
            b.deadline ?? "9999-99-99",
          ),
        );
      }
      if (sortMode === "estimate") {
        return copy.sort(
          (a, b) =>
            (dayPlans.get(a.id)?.minutes ?? a.estimate_minutes ?? 999999) -
            (dayPlans.get(b.id)?.minutes ?? b.estimate_minutes ?? 999999),
        );
      }
      return copy.sort(
        (a, b) =>
          (a.position ?? a.created_at ?? 0) - (b.position ?? b.created_at ?? 0),
      );
    };
  }, [sortMode, today, dayPlans, data?.runningEntry?.taskId]);

  interface TaskGroup {
    title: string;
    subtitle?: string;
    tasks: Task[];
  }

  const { groups, viewTitle, webUrl } = useMemo<{
    groups: TaskGroup[];
    viewTitle: string;
    webUrl: string;
  }>(() => {
    if (!data || !partitioner) {
      return {
        groups: [],
        viewTitle: "My Tasks",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
      };
    }

    if (view === "blocks")
      return {
        groups: [],
        viewTitle: "Work Blocks",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
      };

    if (view.startsWith("view_")) {
      // The view is workspace-scoped above. OpenTodo owns its membership and order.
      const matched = savedResult?.tasks ?? [];
      return {
        groups:
          matched.length > 0
            ? [
                {
                  title: safeText(savedView?.name, "Saved View"),
                  subtitle: warnings || safeText(savedView?.query),
                  tasks: sortMode === "default" ? matched : sortTasks(matched),
                },
              ]
            : [],
        viewTitle: safeText(savedView?.name, "Saved View"),
        webUrl: getSavedViewWebUrl(
          extPrefs.serverUrl,
          view.slice("view_".length),
        ),
      };
    }

    const scopeWsId = allowAll ? activeWsId : strictWsId;
    const scopedTasks = partitioner
      .filterTasks(data.tasks, scopeWsId)
      .filter((t) => !t.habit); // Habits have their own dedicated view

    const openTasks = scopedTasks.filter(
      (t) => !t.deleted_at && !t.completed_at,
    );
    const nonSubtaskOpen = openTasks.filter((t) => !t.parent_id);

    if (view === "widget" && widget) {
      const tasks =
        widget.workspaceId === scopeWsId
          ? widgetTasks(scopedTasks, widget.period, today, {
              projectId: widget.projectId,
              limit: Infinity,
              plans: dayPlans,
            })
          : [];
      const project = wsProjects.find((p) => p.id === widget.projectId);
      const viewTitle = [
        taskPeriodLabels[widget.period],
        safeText(project?.name),
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        groups: tasks.length
          ? [
              {
                title: viewTitle,
                tasks: sortMode === "default" ? tasks : sortTasks(tasks),
              },
            ]
          : [],
        viewTitle,
        webUrl: project
          ? getProjectWebUrl(extPrefs.serverUrl, project.id)
          : getBuiltInViewWebUrl(
              extPrefs.serverUrl,
              widget.period === "today" ? "today" : "upcoming",
            ),
      };
    }

    if (view === "today") {
      const todayOpen = openTasks.filter((t) =>
        isTaskInToday(t, today, undefined, dayPlans.has(t.id)),
      );
      const focusIds = new Set(data.me?.closed_list?.focus ?? []);
      if (focusedTaskId) focusIds.add(focusedTaskId);

      const focusTasks: Task[] = [];
      const overdueTasks: Task[] = [];
      const morningTasks: Task[] = [];
      const afternoonTasks: Task[] = [];
      const eveningTasks: Task[] = [];
      const generalTodayTasks: Task[] = [];
      const blockedTasks: Task[] = [];
      const useDayParts = Boolean(data.me?.day_parts);

      for (const t of todayOpen) {
        const isBlocked = isTaskBlocked(t);
        if (focusIds.has(t.id) && !isBlocked) {
          focusTasks.push(t);
        } else if (isBlocked) {
          blockedTasks.push(t);
        } else if (isTaskOverdue(t, today)) {
          overdueTasks.push(t);
        } else {
          const time =
            dayPlans.get(t.id)?.first.time ??
            (t.due?.date === today ? t.due.time : null);
          const part = getEffectiveDayPart(t, time);
          if (part === "evening") {
            eveningTasks.push(t);
          } else if (useDayParts && part === "morning") {
            morningTasks.push(t);
          } else if (useDayParts && part === "afternoon") {
            afternoonTasks.push(t);
          } else {
            generalTodayTasks.push(t);
          }
        }
      }

      const doneToday = scopedTasks
        .filter((t) => isTaskCompletedToday(t, today))
        .sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0));

      const result: TaskGroup[] = [];
      if (focusTasks.length > 0)
        result.push({ title: "Today's Focus", tasks: sortTasks(focusTasks) });
      if (overdueTasks.length > 0)
        result.push({ title: "Overdue", tasks: sortTasks(overdueTasks) });
      if (morningTasks.length > 0)
        result.push({ title: "Morning", tasks: sortTasks(morningTasks) });
      if (afternoonTasks.length > 0)
        result.push({ title: "Afternoon", tasks: sortTasks(afternoonTasks) });
      if (generalTodayTasks.length > 0)
        result.push({ title: "Today", tasks: sortTasks(generalTodayTasks) });
      if (eveningTasks.length > 0)
        result.push({ title: "This Evening", tasks: sortTasks(eveningTasks) });
      if (blockedTasks.length > 0)
        result.push({
          title: "Blocked / Waiting",
          tasks: sortTasks(blockedTasks),
        });
      const first = result[0];
      if (first) {
        const minutes = plannedMinutes(todayOpen, dayPlans, today);
        const limit = data.me?.closed_list?.limit ?? 0;
        const summary = [];
        if (result.length > 1) summary.push(String(first.tasks.length));
        const count =
          limit > 0 ? `${todayOpen.length}/${limit}` : String(todayOpen.length);
        const showDailyCount = result.length > 1 || limit > 0;
        summary.push(showDailyCount ? `${count} open today` : count);
        if (minutes > 0)
          summary.push(
            `${formatDurationMinutes(minutes)} planned${showDailyCount ? "" : " today"}`,
          );
        first.subtitle = summary.join(" · ");
      }
      if (doneToday.length > 0)
        result.push({
          title: `Done Today (${doneToday.length})`,
          tasks: doneToday,
        });

      return {
        groups: result,
        viewTitle: "Today",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
      };
    }

    if (view === "inbox") {
      const inbox = nonSubtaskOpen.filter(
        (t) =>
          !t.project_id &&
          !isTaskSomeday(t) &&
          !t.sector &&
          (!t.start || t.start <= today),
      );
      return {
        groups:
          inbox.length > 0 ? [{ title: "Inbox", tasks: sortTasks(inbox) }] : [],
        viewTitle: "Inbox",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "inbox"),
      };
    }

    if (view === "upcoming") {
      const upcoming = openTasks.filter(
        (t) => dayPlans.has(t.id) || isTaskUpcoming(t, today, 30),
      );
      const byDate = new Map<string, Task[]>();
      for (const t of upcoming) {
        const d =
          dayPlans.get(t.id)?.first.date ?? t.due?.date ?? t.deadline ?? "";
        const list = byDate.get(d) ?? [];
        list.push(t);
        byDate.set(d, list);
      }
      const result: TaskGroup[] = [...byDate.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dateStr, list]) => ({
          title: formatDueLabel({ date: dateStr }, today),
          subtitle: dateStr,
          tasks: sortTasks(list),
        }));
      return {
        groups: result,
        viewTitle: "Upcoming (30 Days)",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "upcoming"),
      };
    }

    if (view === "anytime") {
      const available = nonSubtaskOpen.filter(isTaskAvailable);
      return {
        groups:
          available.length > 0
            ? [{ title: "Available Tasks", tasks: sortTasks(available) }]
            : [],
        viewTitle: "Anytime (Available)",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "anytime"),
      };
    }

    if (view === "someday") {
      const someday = nonSubtaskOpen.filter((t) => isTaskSomeday(t));
      return {
        groups:
          someday.length > 0
            ? [{ title: "Someday", tasks: sortTasks(someday) }]
            : [],
        viewTitle: "Someday",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "someday"),
      };
    }

    if (view === "sectors") {
      const sectorTasks = openTasks.filter((t) => Boolean(t.sector));
      const bySector = new Map<string, Task[]>();
      for (const t of sectorTasks) {
        const key = t.sector!;
        const list = bySector.get(key) ?? [];
        list.push(t);
        bySector.set(key, list);
      }
      const result: TaskGroup[] = [...bySector.entries()]
        .sort(([a], [b]) => {
          const ca = isSectorCarriedOver(a) ? 0 : 1;
          const cb = isSectorCarriedOver(b) ? 0 : 1;
          return ca - cb || a.localeCompare(b);
        })
        .map(([sec, list]) => ({
          title: formatSectorLabel(sec),
          tasks: sortTasks(list),
        }));
      return {
        groups: result,
        viewTitle: "Time Sectors",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
      };
    }

    if (view === "completed") {
      const completed = scopedTasks
        .filter((t) => !t.deleted_at && Boolean(t.completed_at))
        .sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0))
        .slice(0, 100);
      return {
        groups:
          completed.length > 0
            ? [{ title: "Recently Completed", tasks: completed }]
            : [],
        viewTitle: "Completed",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "completed"),
      };
    }

    if (view === "trash") {
      const trashed = scopedTasks
        .filter((t) => Boolean(t.deleted_at))
        .sort((a, b) => (b.deleted_at ?? 0) - (a.deleted_at ?? 0));
      return {
        groups: trashed.length > 0 ? [{ title: "Trash", tasks: trashed }] : [],
        viewTitle: "Trash",
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "trash"),
      };
    }

    if (view.startsWith("project_")) {
      const projectId = view.slice("project_".length);
      const proj = data.projects.find((p) => p.id === projectId);
      const projTasks = projectListTasks(openTasks, data.sections).filter(
        (t) => t.project_id === projectId && !t.parent_id,
      );
      const projSections = data.sections
        .filter(
          (s) =>
            s.project_id === projectId &&
            !s.deleted_at &&
            s.archived_at == null,
        )
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

      const result: TaskGroup[] = [];
      const unsectioned = projTasks.filter((t) => !t.section_id);
      if (unsectioned.length > 0) {
        result.push({
          title:
            projSections.length > 0
              ? "No Section"
              : safeText(proj?.name, "Tasks"),
          tasks: sortTasks(unsectioned),
        });
      }
      for (const sec of projSections) {
        const secTasks = projTasks.filter((t) => t.section_id === sec.id);
        if (secTasks.length > 0) {
          result.push({
            title: safeText(sec.name),
            tasks: sortTasks(secTasks),
          });
        }
      }
      if (proj?.reusable) {
        const doneReusable = projectListTasks(scopedTasks, data.sections)
          .filter(
            (t) =>
              !t.deleted_at &&
              Boolean(t.completed_at) &&
              t.project_id === projectId,
          )
          .sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0))
          .slice(0, 30);
        if (doneReusable.length > 0) {
          result.push({ title: "Completed (Reusable)", tasks: doneReusable });
        }
      }
      return {
        groups: result,
        viewTitle: safeText(proj?.name, "Project"),
        webUrl: getProjectWebUrl(extPrefs.serverUrl, projectId),
      };
    }

    if (view.startsWith("label_")) {
      const labelId = view.slice("label_".length);
      const label = data.labels.find((l) => l.id === labelId);
      const labeled = openTasks.filter((t) => t.labels?.includes(labelId));
      return {
        groups:
          labeled.length > 0
            ? [
                {
                  title: `@${safeText(label?.name, "Label")}`,
                  tasks: sortTasks(labeled),
                },
              ]
            : [],
        viewTitle: `@${safeText(label?.name, "Label")}`,
        webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
      };
    }

    return {
      groups: [],
      viewTitle: "My Tasks",
      webUrl: getBuiltInViewWebUrl(extPrefs.serverUrl, "today"),
    };
  }, [
    data,
    partitioner,
    allowAll,
    activeWsId,
    strictWsId,
    widget,
    wsProjects,
    savedView,
    savedResult,
    warnings,
    sortMode,
    view,
    today,
    dayPlans,
    focusedTaskId,
    sortTasks,
    extPrefs.serverUrl,
  ]);

  const sortAction = (
    <ActionPanel.Submenu
      title={`Sort: ${sortMode.charAt(0).toUpperCase() + sortMode.slice(1)}`}
      icon={Icon.ArrowUpCircle}
      shortcut={commandShortcut("s", "opt")}
    >
      {(
        [
          "default",
          "urgency",
          "priority",
          "due",
          "deadline",
          "estimate",
        ] as SortMode[]
      ).map((mode) => (
        <Action
          key={mode}
          title={
            mode === "urgency"
              ? "Urgency Score (OpenTodo)"
              : mode.charAt(0).toUpperCase() + mode.slice(1)
          }
          icon={sortMode === mode ? Icon.CheckCircle : Icon.Circle}
          onAction={() => setSortMode(mode)}
        />
      ))}
    </ActionPanel.Submenu>
  );

  const createTaskAction = data && partitioner && (
    <Action.Push
      title="Create Task"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <TaskForm
          mode="create"
          me={data.me}
          initialProjectId={
            view === "widget"
              ? (wsProjects.find((p) => p.id === widget?.projectId)?.id ?? null)
              : view.startsWith("project_")
                ? view.slice("project_".length)
                : null
          }
          workspaces={workspaces}
          activeWorkspaceId={strictWsId}
          projects={data.projects}
          sections={data.sections}
          labels={data.labels}
          partitioner={partitioner}
          onSaved={async () => {
            await revalidate();
          }}
        />
      }
    />
  );

  const logWinAction = (
    <Action.Push
      title="Log a Win (Completed Today)"
      icon={Icon.Trophy}
      shortcut={commandShortcut("l", "shift")}
      target={
        <LogWinForm
          workspaceId={strictWsId}
          workspaces={workspaces}
          onLogged={async () => {
            await revalidate();
          }}
        />
      }
    />
  );

  const quicklinkUrl = useMemo(
    () =>
      createDeeplink({
        command: "my-tasks",
        context: {
          view,
          workspaceId: savedView ? strictWsId : undefined,
          widget: view === "widget" ? widget : undefined,
        },
      }),
    [view, savedView, strictWsId, widget],
  );

  const quickCreateOrgActions = (
    <>
      <Action.Push
        title="Create Label in Workspace"
        icon={Icon.Tag}
        target={
          <CreateLabelForm
            workspaceId={strictWsId}
            workspaces={workspaces}
            onCreated={async () => {
              await revalidate();
            }}
          />
        }
      />
      <Action.Push
        title="Create Saved Filter View"
        icon={Icon.Filter}
        target={
          <CreateSavedViewForm
            workspaceId={strictWsId}
            workspaces={workspaces}
            onCreated={async () => {
              await revalidate();
            }}
          />
        }
      />
      <Action.CreateQuicklink
        title={`Create Quicklink to "${viewTitle}"`}
        quicklink={{
          name: `OpenTodo · ${viewTitle}`,
          link: quicklinkUrl,
        }}
      />
    </>
  );

  return (
    <List
      isLoading={!wsState.isLoaded || isLoading || viewsLoading}
      searchBarPlaceholder={
        data
          ? `Filter ${viewTitle} (${shortcutLabels.switchWorkspace} to switch workspaces)`
          : "Filter tasks"
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Select View"
          value={view}
          onChange={(v) => setView(v as ViewId)}
        >
          {/* Keep a deep-linked selection while the workspace and view list load. */}
          {missingView && (
            <List.Dropdown.Item
              title="Saved View"
              value={view}
              icon={Icon.Filter}
            />
          )}
          {widget && (
            <List.Dropdown.Item
              title={taskPeriodLabels[widget.period]}
              value="widget"
              icon={Icon.List}
            />
          )}
          <List.Dropdown.Section title="Built-in Views">
            <List.Dropdown.Item
              title="Today"
              value="today"
              icon={{ source: Icon.Calendar, tintColor: Color.Green }}
            />
            <List.Dropdown.Item
              title="Work Blocks"
              value="blocks"
              icon={{ source: Icon.Clock, tintColor: Color.Blue }}
            />
            <List.Dropdown.Item
              title="Inbox"
              value="inbox"
              icon={{ source: Icon.Tray, tintColor: Color.Blue }}
            />
            <List.Dropdown.Item
              title="Upcoming (30 Days)"
              value="upcoming"
              icon={{ source: Icon.Calendar, tintColor: Color.Purple }}
            />
            <List.Dropdown.Item
              title="Anytime (Available)"
              value="anytime"
              icon={{ source: Icon.Layers, tintColor: Color.Blue }}
            />
            <List.Dropdown.Item
              title="Time Sectors"
              value="sectors"
              icon={{ source: Icon.Clock, tintColor: Color.Orange }}
            />
            <List.Dropdown.Item
              title="Someday"
              value="someday"
              icon={{ source: Icon.Moon, tintColor: Color.SecondaryText }}
            />
            <List.Dropdown.Item
              title="Completed"
              value="completed"
              icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            />
            <List.Dropdown.Item
              title="Trash"
              value="trash"
              icon={{ source: Icon.Trash, tintColor: Color.Red }}
            />
          </List.Dropdown.Section>

          {wsProjects.length > 0 && (
            <List.Dropdown.Section
              title={`Projects · ${safeText(wsState.activeWorkspace?.name)}`}
            >
              {wsProjects.map((p) => (
                <List.Dropdown.Item
                  key={p.id}
                  title={safeText(p.name)}
                  value={`project_${p.id}`}
                  icon={getProjectIcon(p)}
                />
              ))}
            </List.Dropdown.Section>
          )}

          {wsLabels.length > 0 && (
            <List.Dropdown.Section
              title={`Labels · ${safeText(wsState.activeWorkspace?.name)}`}
            >
              {wsLabels.map((l) => (
                <List.Dropdown.Item
                  key={l.id}
                  title={`@${safeText(l.name)}`}
                  value={`label_${l.id}`}
                  icon={{
                    source: Icon.Tag,
                    tintColor: resolveColor(l.color, Color.Blue),
                  }}
                />
              ))}
            </List.Dropdown.Section>
          )}

          {wsSavedViews.length > 0 && (
            <List.Dropdown.Section
              title={`Saved Views · ${safeText(wsState.activeWorkspace?.name)}`}
            >
              {wsSavedViews.map((sv) => (
                <List.Dropdown.Item
                  key={sv.id}
                  title={safeText(sv.name)}
                  value={`view_${sv.id}`}
                  icon={{
                    source: Icon.Filter,
                    tintColor: resolveColor(sv.color, Color.Purple),
                  }}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <OpenTodoErrorView error={error} onRetry={revalidate} />
      ) : !wsState.isLoaded || !data ? null : viewError ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load saved view"
          description={safeText(viewError)}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Saved View in OpenTodo"
                url={webUrl}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : view === "blocks" && wsState.activeWorkspace && partitioner ? (
        <WorkBlockAgenda
          scope={getOpenTodoClient().scope}
          workspace={wsState.activeWorkspace}
          workspaces={workspaces}
          tasks={partitioner.filterTasks(data.tasks, strictWsId)}
          onRefresh={revalidate}
          optimisticMutate={optimisticMutate}
          onSwitch={switchWorkspace}
        />
      ) : groups.length === 0 ? (
        <List.EmptyView
          icon={
            warnings
              ? Icon.ExclamationMark
              : view === "trash"
                ? Icon.Trash
                : Icon.CheckCircle
          }
          title={
            viewsLoading
              ? "Loading saved view…"
              : view === "trash"
                ? "Trash is empty"
                : `No tasks in ${viewTitle}`
          }
          description={
            warnings ||
            (wsState.activeWorkspace
              ? `Workspace: ${allowAll && wsState.isAllWorkspaces ? "All Workspaces" : safeText(wsState.activeWorkspace.name)}. Press ${shortcutLabels.create} to create a task or ${shortcutLabels.switchWorkspace} to switch workspace.`
              : `Press ${shortcutLabels.create} to create a task.`)
          }
          actions={
            <ActionPanel>
              {createTaskAction}
              {logWinAction}
              {sortAction}
              {quickCreateOrgActions}
              <WorkspaceSwitcherAction
                workspaces={workspaces}
                selectedId={wsState.selectedId}
                allowAll={allowAll}
                onSelect={switchWorkspace}
              />
              <Action.OpenInBrowser
                title={`Open ${viewTitle} in OpenTodo`}
                url={webUrl}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        groups.map((group) => (
          <List.Section
            key={group.title}
            title={group.title}
            subtitle={group.subtitle ?? `${group.tasks.length}`}
          >
            {group.tasks.map((task) => (
              <TaskListItem
                key={task.id}
                task={task}
                dayPlan={dayPlans.get(task.id)}
                allTasks={data!.tasks}
                workspaces={workspaces}
                selectedWorkspaceId={wsState.selectedId}
                showWorkspaceBadge={
                  (allowAll && wsState.selectedId === ALL_WORKSPACES_ID) ||
                  (!!savedView &&
                    partitioner!.getTaskWorkspaceId(task) !== strictWsId)
                }
                allowAllWorkspaces={allowAll}
                projects={data!.projects}
                sections={data!.sections}
                labels={data!.labels}
                fields={data!.fields}
                runningEntry={data!.runningEntry}
                focusedTaskId={focusedTaskId}
                partitioner={partitioner!}
                onSelectWorkspace={switchWorkspace}
                onRefresh={async () => {
                  await revalidate();
                }}
                optimisticMutate={optimisticMutate}
                onFocusChanged={onFocusChanged}
                extraActions={
                  <>
                    {createTaskAction}
                    {logWinAction}
                    {sortAction}
                    {quickCreateOrgActions}
                    {view === "trash" && (
                      <Action
                        title="Empty Entire Trash"
                        style={Action.Style.Destructive}
                        icon={Icon.Trash}
                        onAction={async () => {
                          if (
                            await confirmAlert({
                              title: "Empty Trash?",
                              message:
                                "All trashed tasks, projects, and notes will be permanently deleted.",
                              primaryAction: {
                                title: "Empty Trash",
                                style: Alert.ActionStyle.Destructive,
                              },
                            })
                          ) {
                            await getOpenTodoClient().purgeTrash();
                            await showToast({
                              style: Toast.Style.Success,
                              title: "Trash emptied",
                            });
                            await revalidate();
                          }
                        }}
                      />
                    )}
                  </>
                }
              />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}
