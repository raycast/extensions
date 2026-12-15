import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { TaskSource, taskViews } from "../composables/TaskViews";
import { taskCounts, WidgetSession } from "../composables/WidgetData";
import { launchFromWidget } from "../composables/WidgetLaunch";
import { useWidgetData } from "../composables/useWidgetData";

const icons = {
  new: { source: Icon.Stars, tintColor: Color.Blue },
  "my-tasks": { source: Icon.Person, tintColor: "#7D65FF" },
  private: { source: Icon.Lock, tintColor: Color.Orange },
};
const { taskView } = getPreferenceValues<Preferences.Widgets.TaskCount>();
const load = (session: WidgetSession, now: Date) => taskCounts(session, now, taskView);

export default function TaskCount() {
  const { snapshot, loading, stale, status, refreshAction } = useWidgetData("counts:" + taskView, load);
  if (!snapshot) return status;
  const openInBrowser = (source: TaskSource) => (
    <Action.OpenInBrowser
      key={source}
      title={`Open ${taskViews[source].title} in awork`}
      url={snapshot.url + "/tasks/views/" + source}
    />
  );
  const actionsFor = (source: TaskSource) => (
    <ActionPanel>
      <Action
        title={`Open ${taskViews[source].title} in Raycast`}
        icon={icons[source]}
        onAction={() => launchFromWidget(taskViews[source].command)}
      />
      {openInBrowser(source)}
      {refreshAction}
    </ActionPanel>
  );
  if (taskView !== "all") {
    return (
      <Widget.Stats isLoading={loading} actions={actionsFor(taskView)}>
        <Widget.Stats.Item
          title={taskViews[taskView].title}
          value={String(snapshot.data[0].count)}
          isStale={!!stale}
          tooltip={stale}
        />
      </Widget.Stats>
    );
  }
  return (
    <Widget.List
      layout="rows"
      isLoading={loading}
      actions={
        <ActionPanel>
          {snapshot.data.map(({ source }) => openInBrowser(source))}
          {refreshAction}
        </ActionPanel>
      }
    >
      {snapshot.data.map(({ source, count }) => (
        <Widget.List.Item
          key={source}
          id={source}
          title={taskViews[source].title}
          icon={icons[source]}
          accessories={[{ text: String(count), icon: stale ? Icon.Clock : undefined, tooltip: stale }]}
          actions={actionsFor(source)}
        />
      ))}
    </Widget.List>
  );
}
