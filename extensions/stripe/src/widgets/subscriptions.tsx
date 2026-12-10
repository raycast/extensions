import { Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps, statProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import { isSubscriptionsSummaryFor, loadSubscriptions, subscriptionsStats } from "@src/lib/widgets/subscriptions";
import type { WidgetPreferences } from "@src/lib/widgets/target";
import { parseWidgetPeriod } from "@src/lib/widgets/time";
import { describeEarlierPeriod } from "@src/lib/widgets/volume";

const COMMAND = { name: "manage-customers", title: "Manage Subscriptions" };

/**
 * Subscription changes of one account for the period chosen in the widget's preferences (today, this week or this
 * month, in local time): net change, new, cancelled and set to cancel. Counts only; numbers from an earlier period are
 * labelled with their period and marked stale. Read-only.
 */
export default function SubscriptionsWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const period = parseWidgetPeriod(preferences.period);
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  // The period is part of the cache scope: switching the preference never shows another period's numbers.
  const scopedTarget = okTarget ? { ...okTarget, scope: `${okTarget.scope}:${period}` } : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "subscriptions",
    scopedTarget,
    (client) => loadSubscriptions(client, new Date(), period),
    isSubscriptionsSummaryFor(period),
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
          {okTarget && (
            <OpenInDashboardAction title="Open Subscriptions" url={dashboardUrl(okTarget, "subscriptions")} />
          )}
          <OpenCommandAction title={COMMAND.title} command={COMMAND.name} />
        </CardActions>
      }
    >
      <Widget.EmptyState {...getEmptyStateProps(state, { title: "Subscriptions", subtitle: "Loading…" })} />
      {state.kind === "data" &&
        subscriptionsStats(state.data, state.target, describeEarlierPeriod(state.data, Date.now())).map((stat) => (
          <Widget.Stats.Item
            key={stat.id}
            {...statProps({
              stat,
              target: state.target,
              widget: "subscriptions",
              updatedAt,
              refreshFailed: state.refreshFailed,
              command: COMMAND,
            })}
          />
        ))}
    </Widget.Stats>
  );
}
