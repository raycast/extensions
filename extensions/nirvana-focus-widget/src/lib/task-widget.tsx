import { taskIcon, dateAccessory } from "./presentation";
import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  getApplications,
  open as openTarget,
  closeMainWindow,
  showHUD,
  openExtensionPreferences,
} from "@raycast/api";
import {
  ALL,
  defaults,
  filterTasks,
  sortTasks,
  subtitle,
  widgetPreview,
  configLabel,
  type View,
} from "./model";
import { preferences, WEBSITE } from "./nirvana";
import { useView } from "./use-view";
import { FilterActions } from "./actions";
import { canUpdateTask, TaskActions, TrashAction } from "./task-actions";

async function openMacApp() {
  try {
    const apps = await getApplications();
    const app =
      apps.find((a) => a.bundleId === "com.nirvanahq.n3ios") ??
      apps.find((a) => /^(Nirvana|Nirvana for GTD)$/i.test(a.name));
    if (!app) throw new Error("Not installed");
    await openTarget(app.path);
  } catch {
    await openTarget(WEBSITE);
    await showHUD("Nirvana for Mac unavailable · Opened Nirvana Web");
    return;
  }
  await closeMainWindow();
}

export function TaskWidget({ slot, view }: { slot: string; view: View }) {
  const { config, snapshot, error, loading, select, reload, needsSignIn, update } = useView(
    slot,
    defaults(view),
  );
  const display = preferences<Preferences.Widgets.FocusWidget>();
  const tasks = error
    ? []
    : sortTasks(filterTasks(snapshot?.tasks || [], config, display.includeUnassigned), display.sort);
  const { visibleTasks, hasSummary, remaining } = widgetPreview(tasks, display);
  const completableTasks = visibleTasks.filter(
    (task) => snapshot?.canEdit !== false && canUpdateTask(task) && !task.done && task.list !== "trash",
  );
  const open = (id?: string, signIn = false) =>
    launchCommand({
      name: "focus",
      type: LaunchType.UserInitiated,
      context: { slot, config, sort: display.sort, selectedId: id, signIn },
    });
  const app = <Action title="Open Nirvana for Mac" icon="icon.png" onAction={openMacApp} />;
  const web = <Action.OpenInBrowser icon={Icon.Globe} title="Open Nirvana Web" url={WEBSITE} />;
  const destination = display.openWith === "app" ? app : display.openWith === "web" ? web : undefined;
  const list = (id?: string) => (
    <Action
      title={id ? "View in Raycast List" : `Open Full List · ${configLabel(config)} (${tasks.length})`}
      icon={Icon.List}
      onAction={() => open(id)}
    />
  );
  const primary = (id?: string) => destination ?? list(id);
  const alternatives = (id?: string) => (
    <ActionPanel.Section>
      {destination && list(id)}
      {display.openWith !== "app" && app}
      {display.openWith !== "web" && web}
    </ActionPanel.Section>
  );
  const shared = (
    <>
      {!error && config.view !== "trash" && (
        <Action
          title={config.view === "projects" ? "New Project" : "New Task"}
          icon={Icon.Plus}
          onAction={() =>
            launchCommand({ name: "create", type: LaunchType.UserInitiated, context: { config } })
          }
        />
      )}
      <FilterActions config={config} snapshot={snapshot} select={select} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} />
      <Action title="Connection Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={loading}
      actions={
        <ActionPanel>
          {needsSignIn ? (
            <Action title="Sign in to Nirvana" icon={Icon.Person} onAction={() => open(undefined, true)} />
          ) : (
            primary()
          )}
          {completableTasks.length > 0 && (
            <ActionPanel.Submenu title="Mark a Task as Completed" icon={Icon.Checkmark}>
              {completableTasks.map((task) => (
                <Action
                  key={task.id}
                  icon={Icon.Checkmark}
                  title={[task.name, task.project?.name, config.area === ALL ? task.areas.join(", ") : ""]
                    .filter(Boolean)
                    .join(" · ")}
                  onAction={() => update(task, { completed: true }, "Task Completed")}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {shared}
          {needsSignIn ? (
            <>
              {app}
              {web}
            </>
          ) : (
            alternatives()
          )}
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
              {primary()}
              {shared}
              {alternatives()}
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
                {primary(task.id)}
                {snapshot?.canEdit !== false && <TaskActions task={task} update={update} />}
                {shared}
                {alternatives(task.id)}
                <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Task Name" content={task.name} />
                {snapshot?.canEdit && <TrashAction task={task} update={update} />}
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
              <Action
                title="Open Full List"
                icon={Icon.List}
                onAction={() => open(tasks[visibleTasks.length]?.id)}
              />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
