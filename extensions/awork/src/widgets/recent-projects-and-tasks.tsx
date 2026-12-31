import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { recordActivity, refKey } from "../composables/ActivityHistory";
import { recentActivity, RecentItem, RecentOptions } from "../composables/RecentActivity";
import { useWidgetData } from "../composables/useWidgetData";
import { WidgetSession } from "../composables/WidgetData";
import { launchFromWidget as launch } from "../composables/WidgetLaunch";

const { show, activitySource, itemCount, includeClosed, includeCompleted } =
  getPreferenceValues<Preferences.Widgets.RecentProjectsAndTasks>();
const options: RecentOptions = { show, activitySource, itemCount, includeClosed, includeCompleted };
const load = (session: WidgetSession) => recentActivity(session, options);

function itemActions(item: RecentItem, workspace: string) {
  const { projectId, isBillable, typeOfWorkId } = item;
  const task = item.kind === "task";
  const url = workspace + (task ? "/tasks/" : "/projects/") + (item.key || item.id);
  return (
    <ActionPanel>
      <Action.OpenInBrowser
        title="Open in awork"
        url={url}
        onOpen={() => recordActivity({ kind: item.kind, id: item.id })}
      />
      <Action
        title="Log Time"
        icon={Icon.Clock}
        onAction={() =>
          launch("logTime", {
            projectId,
            taskId: task ? item.id : undefined,
            typeOfWorkId,
            isBillable,
          })
        }
      />
      <Action.CopyToClipboard title="Copy URL" content={url} />
      {!task && <Action title="Create Task" icon={Icon.Plus} onAction={() => launch("createTask", { projectId })} />}
      {!task && (
        <Action title="Show Project Tasks" icon={Icon.BulletPoints} onAction={() => launch("tasks", { projectId })} />
      )}
    </ActionPanel>
  );
}

export default function RecentProjectsAndTasks() {
  const { snapshot, loading, stale, emptyState, refreshAction, signInAction } = useWidgetData(
    "recent:" + JSON.stringify(options),
    load,
  );
  return (
    <Widget.List
      layout="rows"
      isLoading={loading}
      actions={
        <ActionPanel>
          {snapshot && (
            <Action
              title={show === "projects" ? "Search Projects" : "Search Tasks"}
              icon={Icon.MagnifyingGlass}
              onAction={() => launch(show === "projects" ? "projects" : "tasks")}
            />
          )}
          {signInAction}
          {refreshAction}
        </ActionPanel>
      }
    >
      {emptyState(
        "No Recent Activity",
        activitySource === "used"
          ? "Open a project or task in Raycast"
          : activitySource === "tracked"
            ? "Log time on a project or task"
            : "Try changing the widget filters",
      )}
      {snapshot &&
        snapshot.data.map((item) => {
          const id = refKey(item);
          const project = item.kind === "project";
          return (
            <Widget.List.Item
              key={id}
              id={id}
              title={item.name}
              subtitle={project ? undefined : (item.projectName ?? (item.projectId ? undefined : "Private task"))}
              icon={project ? { source: Icon.Folder, tintColor: "#7D65FF" } : Icon.CheckCircle}
              accessories={stale ? [{ icon: Icon.Clock, tooltip: stale }] : undefined}
              actions={itemActions(item, snapshot.url)}
            />
          );
        })}
    </Widget.List>
  );
}
