import { ActionPanel, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import { getStaleProps } from "@src/lib/widgets/stale";
import type { WidgetPreferences } from "@src/lib/widgets/target";
import {
  isEarlierTrend,
  isVolumeTrendSummaryFor,
  loadVolumeTrend,
  parseTrendDays,
  volumeTrendCharts,
  volumeTrendEmpty,
  type TrendAccessory,
} from "@src/lib/widgets/volume-trend";

const LINE_COLORS = [Color.Blue, Color.Purple];

const toAccessory = (accessory: TrendAccessory): Widget.Accessory => ({
  text: {
    value: accessory.text,
    ...(accessory.tone === "up" ? { color: Color.Green } : accessory.tone === "down" ? { color: Color.Red } : {}),
  },
  tooltip: accessory.tooltip,
});

/**
 * Gross volume per local day for the last 7, 14 or 30 days (the `days` preference) of one account, one chart per
 * currency, with the total and the change from the days before. Only what Stripe returned: days the capped read didn't
 * reach are gaps, and then there is no comparison. Read-only.
 */
export default function VolumeTrendWidget() {
  const preferences = getPreferenceValues<WidgetPreferences & { days?: string }>();
  const days = parseTrendDays(preferences.days);
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  // The number of days is part of the cache scope: switching the preference never shows another length's chart.
  const scopedTarget = okTarget ? { ...okTarget, scope: `${okTarget.scope}:${days}d` } : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "volume-trend",
    scopedTarget,
    (client) => loadVolumeTrend(client, new Date(), days),
    isVolumeTrendSummaryFor(days),
  );
  const state = getCardState({ targetState: target.targetState, targetError: target.targetError, data, error });
  const reload = () => {
    target.revalidate();
    revalidate();
  };
  const charts = state.kind === "data" ? volumeTrendCharts(state.data, state.target) : [];
  const paymentsUrl = okTarget ? dashboardUrl(okTarget, "payments") : undefined;
  const itemActions = (
    <ActionPanel>
      {paymentsUrl && <OpenInDashboardAction title="Open Payments" url={paymentsUrl} />}
      <OpenCommandAction title="View Charges" command="charges" />
    </ActionPanel>
  );

  return (
    <Widget.Charts
      isLoading={target.isLoading || isLoading || state.kind === "loading"}
      actions={
        <CardActions state={state} onReload={reload}>
          {paymentsUrl && <OpenInDashboardAction title="Open Payments" url={paymentsUrl} />}
          <OpenCommandAction title="View Charges" command="charges" />
        </CardActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyStateProps(
          state,
          state.kind === "data"
            ? volumeTrendEmpty(state.data, state.target.shortLabel)
            : { title: "Volume Trend", subtitle: "Loading…" },
        )}
      />
      {state.kind === "data" &&
        charts.map((chart, index) => {
          const stale = getStaleProps({
            updatedAt,
            widget: "volume-trend",
            label: state.target.label,
            refreshFailed: state.refreshFailed || isEarlierTrend(state.data, Date.now()),
          });
          const accessories: Widget.Accessory[] = [
            ...(chart.total
              ? [toAccessory({ ...chart.total, tooltip: `${chart.total.tooltip} · ${stale.tooltip}` })]
              : []),
            ...(chart.change ? [toAccessory(chart.change)] : []),
            ...(stale.isStale ? [{ icon: Icon.Clock, tooltip: stale.tooltip }] : []),
          ];
          return (
            <Widget.Charts.Item
              key={chart.id}
              id={chart.id}
              title={chart.title}
              accessories={accessories}
              color={LINE_COLORS[index % LINE_COLORS.length]}
              points={chart.points}
              {...(chart.min !== undefined ? { min: chart.min } : {})}
              {...(chart.referenceLine !== undefined ? { referenceLine: chart.referenceLine } : {})}
              actions={itemActions}
            />
          );
        })}
    </Widget.Charts>
  );
}
