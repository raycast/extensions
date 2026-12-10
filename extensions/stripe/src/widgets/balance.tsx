import { Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps, statProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { isBalanceSummary, loadBalance } from "@src/lib/widgets/balance";
import { getCardState } from "@src/lib/widgets/card-state";
import { WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import type { WidgetPreferences } from "@src/lib/widgets/target";
import { balanceStats } from "@src/lib/widgets/view";

/**
 * Available balance per currency (default currency first, then by code), the next or expected payout, then incoming,
 * for one account. Read-only.
 */
export default function BalanceWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "balance",
    okTarget,
    (client) => loadBalance(client),
    isBalanceSummary,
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
          {okTarget && <OpenInDashboardAction title="Open Balance" url={dashboardUrl(okTarget, "balance/overview")} />}
          <OpenCommandAction title="View Balance" command="balance" />
        </CardActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyStateProps(state, {
          title: state.kind === "data" ? "No Balance" : "Balance",
          subtitle: state.kind === "data" ? state.target.shortLabel : "Loading…",
        })}
      />
      {state.kind === "data" &&
        balanceStats(state.data, state.target, WIDGET_MAX_ITEMS).map((stat) => (
          <Widget.Stats.Item
            key={stat.id}
            {...statProps({
              stat,
              target: state.target,
              widget: "balance",
              updatedAt,
              refreshFailed: state.refreshFailed,
              command: { name: "balance", title: "View Balance" },
            })}
          />
        ))}
    </Widget.Stats>
  );
}
