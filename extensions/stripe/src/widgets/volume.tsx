import { Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps, statProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import type { WidgetPreferences } from "@src/lib/widgets/target";
import { parseWidgetPeriod } from "@src/lib/widgets/time";
import { describeEarlierPeriod, isVolumeSummaryFor, loadVolume } from "@src/lib/widgets/volume";
import { volumeStats } from "@src/lib/widgets/view";

/**
 * Gross volume per currency, successful payments, refunds and failed payments for one account, for the period chosen in
 * the widget's preferences (today, this week or this month, in local time). Numbers from an earlier period (no refresh
 * succeeded since it changed) are labelled with their period and marked stale. Read-only.
 */
export default function VolumeWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const period = parseWidgetPeriod(preferences.period);
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  // The period is part of the cache scope: switching the preference never shows another period's numbers.
  const scopedTarget = okTarget ? { ...okTarget, scope: `${okTarget.scope}:${period}` } : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "volume",
    scopedTarget,
    (client) => loadVolume(client, new Date(), period),
    isVolumeSummaryFor(period),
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
      <Widget.EmptyState {...getEmptyStateProps(state, { title: "Volume", subtitle: "Loading…" })} />
      {state.kind === "data" &&
        volumeStats(state.data, state.target, describeEarlierPeriod(state.data, Date.now())).map((stat) => (
          <Widget.Stats.Item
            key={stat.id}
            {...statProps({
              stat,
              target: state.target,
              widget: "volume",
              updatedAt,
              refreshFailed: state.refreshFailed,
              command: { name: "charges", title: "View Charges" },
            })}
          />
        ))}
    </Widget.Stats>
  );
}
