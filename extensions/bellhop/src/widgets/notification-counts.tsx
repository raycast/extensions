/** Aggregate card. It never displays app names and never infers an archive count. */
import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { showView, useWidgetData } from "../widget-support.ts";

/**
 * Show aggregate counts using the shared widget visibility rules without rendering
 * sender names or app paths.
 */
export default function Counts(): React.JSX.Element {
  const prefs = getPreferenceValues<Preferences.Widgets.NotificationCounts>();
  const { data, issue, isLoading, refresh } = useWidgetData(
    prefs.countScope ?? "follow",
    prefs.refreshSeconds ?? "15",
  );
  const totals = data?.missingGroup ? undefined : data?.totals;
  const share = totals?.protectedShare;
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title={issue ? "Open Diagnostics" : "Review Notifications"}
            icon={Icon.Bell}
            onAction={() =>
              showView(
                issue
                  ? "notification-diagnostics"
                  : "clear-notifications-by-app",
              )
            }
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={() => refresh().then(() => undefined)}
          />
          <Action
            title="View Statistics"
            icon={Icon.BarChart}
            onAction={() => showView("notification-statistics")}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={issue?.title ?? "Choose a group"}
        subtitle={issue?.subtitle ?? "Change your Notifications widget filter"}
      />
      {totals && (
        <Widget.Stats.Item
          title="Waiting"
          value={totals.waiting}
          tooltip="Total in the selected view. A dash means the count is unknown."
        />
      )}
      {totals && (
        <Widget.Stats.Item
          title="Ready"
          value={totals.ready}
          color={Color.Blue}
          fraction={share === undefined ? undefined : 1 - share}
          tooltip="Unprotected notifications in this view"
        />
      )}
      {totals && (
        <Widget.Stats.Item
          title="Protected"
          value={totals.kept}
          color={Color.Green}
          fraction={share}
          tooltip="Skipped by general clears"
        />
      )}
      {totals && (
        <Widget.Stats.Item
          title="Apps"
          value={String(totals.apps)}
          tooltip="Apps with notifications waiting"
        />
      )}
    </Widget.Stats>
  );
}
