import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { progress, trackedSeconds } from "../composables/WidgetData";
import { launchFromWidget } from "../composables/WidgetLaunch";
import { useWidgetData } from "../composables/useWidgetData";

export default function TrackedTimeToday() {
  const { workDayHours } = getPreferenceValues<Preferences.Widgets.TrackedTimeToday>();
  const { snapshot, loading, stale, emptyState, refreshAction, signInAction } = useWidgetData("today", trackedSeconds);
  const metric = snapshot && progress(snapshot.data, workDayHours);
  return (
    <Widget.Gauges
      isLoading={loading}
      actions={
        <ActionPanel>
          {snapshot && <Action title="Log Time" icon={Icon.Clock} onAction={() => launchFromWidget("logTime")} />}
          {snapshot && (
            <Action.OpenInBrowser
              title="Open Time Tracking in awork"
              url={snapshot.url + "/time-tracking/my-day/day"}
            />
          )}
          {signInAction}
          {refreshAction}
        </ActionPanel>
      }
    >
      {emptyState("No Tracked Time")}
      {snapshot && metric && (
        <Widget.Gauges.Item
          title={`Today · ${metric.subtitle}`}
          value={metric.value + " h"}
          fraction={metric.fraction}
          color="#7D65FF"
          isStale={!!stale}
          tooltip={stale ?? new Date(snapshot.timestamp).toLocaleDateString()}
        />
      )}
    </Widget.Gauges>
  );
}
