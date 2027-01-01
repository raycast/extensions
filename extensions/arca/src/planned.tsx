import { useEffect, useState } from "react";
import { useLocalStorage } from "@raycast/utils";
import { List, getPreferenceValues, showToast, Toast } from "@raycast/api";
import {
  bucketLabel,
  DONE_CATEGORIES,
  fetchAssignedTasks,
  getTaskBucket,
  Task,
  TaskItem,
  toDateStr,
  Workspace,
} from "./shared";

function sortBuckets(buckets: string[]): string[] {
  const ORDER = ["overdue", "today", "tomorrow"];
  return buckets.sort((a, b) => {
    if (a === "no_due_date") return 1;
    if (b === "no_due_date") return -1;
    const ai = ORDER.indexOf(a);
    const bi = ORDER.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
}

// ── Command ───────────────────────────────────────────────────────────────────

export default function Command() {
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
        const { workspaces, slugMap, tasks: allTasks, failedWorkspaces } = await fetchAssignedTasks(apiKey);
        setWorkspaces(workspaces);
        setSlugMap(slugMap);
        if (failedWorkspaces?.length) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not load some workspaces",
            message: failedWorkspaces.join(", "),
          });
        }

        // Keep only tasks that have a due or start date, sorted chronologically
        const planned = allTasks
          .filter((t) => t.due_date != null || t.start_date != null)
          .sort((a, b) => {
            const aDate = a.due_date ?? a.start_date!;
            const bDate = b.due_date ?? b.start_date!;
            return new Date(aDate).getTime() - new Date(bDate).getTime();
          });

        setTasks(planned);
      } catch (err) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not load planned tasks",
          message: err instanceof Error ? err.message : "Request failed",
        });
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const today = new Date();
  const todayStr = toDateStr(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const tomorrowStr = toDateStr(tomorrow);

  const visibleTasks = tasks
    .filter((t) => selectedWorkspaceId === "all" || String(t.workspace_id) === selectedWorkspaceId)
    .filter((t) => (showCompleted ?? false) || !DONE_CATEGORIES.has(t.status?.category ?? ""));

  const bucketMap = new Map<string, Task[]>();
  for (const task of visibleTasks) {
    const bucket = getTaskBucket(task, todayStr, tomorrowStr);
    if (!bucketMap.has(bucket)) bucketMap.set(bucket, []);
    bucketMap.get(bucket)!.push(task);
  }

  const sortedBuckets = sortBuckets(Array.from(bucketMap.keys()));

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Planned"
      searchBarPlaceholder="Search planned tasks…"
      searchBarAccessory={
        <List.Dropdown tooltip="Workspace" onChange={setSelectedWorkspaceId}>
          <List.Dropdown.Item title="All Workspaces" value="all" />
          {workspaces.map((ws) => (
            <List.Dropdown.Item key={ws.id} title={ws.name} value={String(ws.id)} />
          ))}
        </List.Dropdown>
      }
    >
      {sortedBuckets.map((bucket) => {
        const bucketTasks = bucketMap.get(bucket)!;
        return (
          <List.Section key={bucket} title={bucketLabel(bucket)}>
            {bucketTasks.map((task) => (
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
