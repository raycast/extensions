import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, type Image } from "@raycast/api";
import { CardActions, getEmptyStateProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import {
  isRecentPayments,
  loadRecentPayments,
  recentPaymentItems,
  type PaymentStatus,
} from "@src/lib/widgets/recent-payments";
import type { WidgetPreferences } from "@src/lib/widgets/target";

/** The Charges command's icons, plus partial refunds (as in its detail panel), pending and uncaptured. */
const STATUS_ICONS: Record<PaymentStatus, Image.ImageLike> = {
  refunded: { source: Icon.ArrowUp, tintColor: Color.Red },
  "partially-refunded": { source: Icon.ArrowUp, tintColor: Color.Orange },
  disputed: { source: Icon.ExclamationMark, tintColor: Color.Orange },
  succeeded: { source: Icon.CheckCircle, tintColor: Color.Green },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
  pending: { source: Icon.Clock, tintColor: Color.Yellow },
  uncaptured: { source: Icon.Lock, tintColor: Color.Purple },
  other: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

const COMMAND = { name: "charges", title: "View Charges" };

/**
 * The latest payments (charges) of one account, newest first: amount, customer, status and when. Read-only.
 */
export default function RecentPaymentsWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "recent-payments",
    okTarget,
    (client) => loadRecentPayments(client),
    isRecentPayments,
  );
  const state = getCardState({ targetState: target.targetState, targetError: target.targetError, data, error });
  const reload = () => {
    target.revalidate();
    revalidate();
  };

  return (
    <Widget.List
      layout="rows"
      isLoading={target.isLoading || isLoading || state.kind === "loading"}
      actions={
        <CardActions state={state} onReload={reload}>
          {okTarget && <OpenInDashboardAction title="Open Payments" url={dashboardUrl(okTarget, "payments")} />}
          <OpenCommandAction title={COMMAND.title} command={COMMAND.name} />
        </CardActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyStateProps(state, {
          title: state.kind === "data" ? "No Payments" : "Recent Payments",
          subtitle: state.kind === "data" ? state.target.shortLabel : "Loading…",
        })}
      />
      {state.kind === "data" &&
        recentPaymentItems(state.data, {
          target: state.target,
          now: Date.now(),
          updatedAt,
          refreshFailed: state.refreshFailed,
        }).map((item) => (
          <Widget.List.Item
            key={item.id}
            id={item.id}
            title={item.title}
            subtitle={item.subtitle}
            icon={{ value: STATUS_ICONS[item.status], tooltip: item.iconTooltip }}
            accessories={item.accessories.map((accessory) => ({
              text: accessory.text,
              tooltip: accessory.tooltip,
              icon: accessory.stale ? { source: Icon.Clock, tintColor: Color.Orange } : undefined,
            }))}
            actions={
              <ActionPanel>
                <OpenInDashboardAction title="Open in Dashboard" url={dashboardUrl(state.target, item.dashboardPath)} />
                <Action.CopyToClipboard title="Copy Charge ID" content={item.id} />
                <OpenCommandAction title={COMMAND.title} command={COMMAND.name} />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
