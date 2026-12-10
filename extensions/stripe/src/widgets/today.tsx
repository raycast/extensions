import { Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps, statProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import type { WidgetPreferences } from "@src/lib/widgets/target";
import { loadToday } from "@src/lib/widgets/today";
import { todayStats } from "@src/lib/widgets/view";

/** Today's gross volume, successful payments, refunds and failed payments for one account. Read-only. */
export default function TodayWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(okTarget, (client) =>
    loadToday(client, new Date()),
  );
  const state = getCardState({ targetState: target.targetState, targetError: target.targetError, data, error });
  const reload = () => {
    target.revalidate();
    revalidate();
  };

  return (
    <Widget.Stats
      isLoading={target.isLoading || isLoading || state.kind === "loading"}
      actions={
        <CardActions state={state} onReload={reload}>
          {okTarget && <OpenInDashboardAction title="Open Payments" url={dashboardUrl(okTarget, "payments")} />}
          <OpenCommandAction title="View Charges" command="charges" />
        </CardActions>
      }
    >
      <Widget.EmptyState {...getEmptyStateProps(state, { title: "Today", subtitle: "Loading…" })} />
      {state.kind === "data" &&
        todayStats(state.data, state.target.shortLabel).map((stat) => (
          <Widget.Stats.Item
            key={stat.id}
            {...statProps({
              stat,
              target: state.target,
              widget: "today",
              updatedAt,
              refreshFailed: state.refreshFailed,
              command: { name: "charges", title: "View Charges" },
            })}
          />
        ))}
    </Widget.Stats>
  );
}
