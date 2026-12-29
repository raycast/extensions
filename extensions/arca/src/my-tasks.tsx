import { useEffect, useState } from "react";
import { useLocalStorage } from "@raycast/utils";
import { List, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { DONE_CATEGORIES, fetchAssignedTasks, Task, TaskItem, Workspace } from "./shared";
import WidgetFilterForm from "./widget-filter-form";

const PRIORITY_ORDER = ["urgent", "high", "medium", "low", "none"] as const;
const PRIORITY_LABELS: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "None",
};

type MyTasksLaunchContext = {
  configureWidget?: boolean;
  widget?: string;
};

export default function Command({ launchContext }: { launchContext?: MyTasksLaunchContext }) {
  if (launchContext?.configureWidget) {
    return <WidgetFilterForm widget={launchContext.widget} />;
  }
  return <MyTasksView />;
}

function MyTasksView() {
  const { apiKey, showCompletedTasks } = getPreferenceValues<Preferences>();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [slugMap, setSlugMap] = useState<Map<number, string>>(new Map());
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>("all");
  const { value: showCompleted, setValue: setShowCompleted } = useLocalStorage("showCompleted", showCompletedTasks);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const {
          workspaces: loadedWorkspaces,
          slugMap,
          tasks: allTasks,
          failedWorkspaces,
        } = await fetchAssignedTasks(apiKey);
        setWorkspaces(loadedWorkspaces);
        setSlugMap(slugMap);
        if (failedWorkspaces?.length) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not load some workspaces",
            message: failedWorkspaces.join(", "),
          });
        }

        // Sort: incomplete first, then by due date within each priority group
        allTasks.sort((a, b) => {
          const aDone = DONE_CATEGORIES.has(a.status?.category ?? "") ? 1 : 0;
          const bDone = DONE_CATEGORIES.has(b.status?.category ?? "") ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          if (a.due_date && b.due_date) return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
          if (a.due_date) return -1;
          if (b.due_date) return 1;
          return 0;
        });

        setTasks(allTasks);
      } catch (err) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not load tasks",
          message: err instanceof Error ? err.message : "Request failed",
        });
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const visibleTasks = tasks
    .filter((t) => selectedWorkspaceId === "all" || String(t.workspace_id) === selectedWorkspaceId)
    .filter((t) => (showCompleted ?? false) || !DONE_CATEGORIES.has(t.status?.category ?? ""));

  const grouped = PRIORITY_ORDER.reduce(
    (acc, p) => {
      acc[p] = visibleTasks.filter((t) => (t.priority || "none") === p);
      return acc;
    },
    {} as Record<string, Task[]>,
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle="My Tasks"
      searchBarPlaceholder="Search tasks…"
      searchBarAccessory={
        <List.Dropdown tooltip="Workspace" onChange={setSelectedWorkspaceId}>
          <List.Dropdown.Item title="All Workspaces" value="all" />
          {workspaces.map((ws) => (
            <List.Dropdown.Item key={ws.id} title={ws.name} value={String(ws.id)} />
          ))}
        </List.Dropdown>
      }
    >
      {PRIORITY_ORDER.map((priority) => {
        const group = grouped[priority];
        if (!group.length) return null;
        return (
          <List.Section key={priority} title={PRIORITY_LABELS[priority]}>
            {group.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                slugMap={slugMap}
                apiKey={apiKey}
                showCompleted={showCompleted ?? false}
                onToggleCompleted={() => setShowCompleted(!(showCompleted ?? false))}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
