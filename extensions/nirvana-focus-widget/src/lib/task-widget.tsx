import { taskIcon, dateAccessory } from "./presentation";
import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { ALL, defaults, filterTasks, sortTasks, subtitle, widgetPreview, configLabel, type View } from "./model";
import { preferences, WEBSITE } from "./nirvana";
import { useView } from "./use-view";
import { FilterActions } from "./actions";
import { canUpdateTask, TaskActions } from "./task-actions";

export function TaskWidget({ slot, view }: { slot: string; view: View }) {
  const { config, snapshot, error, loading, select, reload, needsSignIn, update } = useView(slot, defaults(view));
  const display = preferences();
  const tasks = error
    ? []
    : sortTasks(filterTasks(snapshot?.tasks || [], config, display.includeUnassigned), display.sort);
  const { visibleTasks, hasSummary, remaining } = widgetPreview(tasks, display);
  const completableTasks = visibleTasks.filter(
    (task) => snapshot?.canEdit !== false && canUpdateTask(task) && !task.done,
  );
  const open = (id?: string, signIn = false) =>
    launchCommand({
      name: "focus",
      type: LaunchType.UserInitiated,
      context: { slot, config, sort: display.sort, selectedId: id, signIn },
    });
  const shared = (
    <>
      {!error && (
        <Action
          title={config.view === "projects" ? "New Project" : "New Task"}
          icon={Icon.Plus}
          onAction={() => launchCommand({ name: "create", type: LaunchType.UserInitiated, context: { config } })}
        />
      )}
      <FilterActions config={config} snapshot={snapshot} select={select} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} />
      <Action.OpenInBrowser title="Open Nirvana" url={WEBSITE} />
      <Action title="Connection Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action
            title={
              needsSignIn ? "Sign in to Nirvana" : `Open Full List · ${configLabel(config)} (${tasks.length})`
            }
            icon={Icon.List}
            onAction={() => open(undefined, needsSignIn)}
          />
          {completableTasks.length > 0 && (
            <ActionPanel.Submenu title="Mark a Task as Completed" icon={Icon.Checkmark}>
              {completableTasks.map((task) => (
                <Action
                  key={task.id}
                  title={[task.name, task.project?.name, config.area === ALL ? task.areas.join(", ") : ""]
                    .filter(Boolean)
                    .join(" · ")}
                  onAction={() => update(task, { completed: true }, "Task Completed")}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {shared}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          needsSignIn
            ? "Connect to Nirvana"
            : error
              ? "Could Not Load Nirvana"
              : `No Items · ${configLabel(config)}`
        }
        subtitle={error || "Change filters in Actions (⌘ K)"}
      />
      {hasSummary && (
        <Widget.List.Item
          id="__summary__"
          title={configLabel(config)}
          icon="icon.png"
          accessories={[{ text: String(tasks.length) }]}
          actions={
            <ActionPanel>
              <Action title="Open Full List" onAction={() => open()} />
              {shared}
            </ActionPanel>
          }
        />
      )}
      {visibleTasks.map((task) => {
        return (
          <Widget.List.Item
            id={task.id}
            key={task.id}
            title={task.name}
            subtitle={subtitle(task, config, display) || undefined}
            icon={taskIcon(task)}
            accessories={dateAccessory(task, snapshot?.today || "", display.showDates)}
            actions={
              <ActionPanel>
                <Action title="View in Nirvana List" icon={Icon.List} onAction={() => open(task.id)} />
                {snapshot?.canEdit !== false && <TaskActions task={task} update={update} />}
                {shared}
                <Action.CopyToClipboard title="Copy Task Name" content={task.name} />
              </ActionPanel>
            }
          />
        );
      })}
      {remaining > 0 && (
        <Widget.List.Item
          id="__more__"
          title={`View ${remaining} More`}
          icon={Icon.List}
          actions={
            <ActionPanel>
              <Action title="Open Full List" onAction={() => open(tasks[visibleTasks.length]?.id)} />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
