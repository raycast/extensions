import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { progress, trackedSeconds } from "../composables/WidgetData";
import { launchFromWidget } from "../composables/WidgetLaunch";
import { useWidgetData } from "../composables/useWidgetData";

export default function TrackedTimeToday() {
  const { workDayHours } = getPreferenceValues<Preferences.Widgets.TrackedTimeToday>();
  const { snapshot, loading, stale, status, refreshAction } = useWidgetData("today", trackedSeconds);
  if (!snapshot) return status;
  const metric = progress(snapshot.data, workDayHours);
  return (
    <Widget.Gauges
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action title="Log Time" icon={Icon.Clock} onAction={() => launchFromWidget("logTime")} />
          <Action.OpenInBrowser title="Open Time Tracking in awork" url={snapshot.url + "/time-tracking/my-day/day"} />
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.Gauges.Item
        title={`Today · ${metric.subtitle}`}
        value={metric.value + " h"}
        fraction={metric.fraction}
        color="#7D65FF"
        isStale={!!stale}
        tooltip={stale ?? new Date(snapshot.timestamp).toLocaleDateString()}
      />
    </Widget.Gauges>
  );
}
