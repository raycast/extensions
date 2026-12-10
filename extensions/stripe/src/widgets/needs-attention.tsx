import { ActionPanel, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { CardActions, getEmptyStateProps } from "@src/components/widgets/widget-card";
import { OpenCommandAction, OpenInDashboardAction } from "@src/components/widgets/widget-actions";
import { useWidgetData } from "@src/components/widgets/use-widget-data";
import { useWidgetTarget } from "@src/components/widgets/use-widget-target";
import { getCardState } from "@src/lib/widgets/card-state";
import { WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import {
  buildAttentionRows,
  formatAttentionCount,
  isAttentionRows,
  loadNeedsAttention,
  type AttentionKind,
  type AttentionTone,
} from "@src/lib/widgets/needs-attention";
import { getStaleProps } from "@src/lib/widgets/stale";
import type { WidgetPreferences } from "@src/lib/widgets/target";

const TONE_COLORS: Record<AttentionTone, Color> = {
  red: Color.Red,
  orange: Color.Orange,
  secondary: Color.SecondaryText,
};

const KIND_ICONS: Record<AttentionKind, Icon> = {
  dispute: Icon.ExclamationMark,
  payout: Icon.BankNote,
  subscription: Icon.Repeat,
  "failed-charges": Icon.CreditCard,
  more: Icon.Ellipsis,
};

const OPEN_TITLES: Record<AttentionKind, string> = {
  dispute: "Open Dispute",
  payout: "Open Payout",
  subscription: "Open Subscription",
  "failed-charges": "Open Failed Payments",
  more: "Open Dashboard",
};

/**
 * Open disputes by evidence deadline, failed payouts, past-due subscriptions and recent failed payments for one
 * account, one row each (the first row names the account). Nothing to do shows "All Clear". Read-only.
 */
export default function NeedsAttentionWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const target = useWidgetTarget(preferences);
  const okTarget = target.targetState?.kind === "ok" ? target.targetState.target : undefined;
  // The header row takes one of the card's items.
  const { data, updatedAt, error, isLoading, revalidate } = useWidgetData(
    "needs-attention",
    okTarget,
    async (client) => {
      const now = new Date();
      return buildAttentionRows(await loadNeedsAttention(client, now), now, WIDGET_MAX_ITEMS - 1);
    },
    isAttentionRows,
  );
  const state = getCardState({ targetState: target.targetState, targetError: target.targetError, data, error });
  const reload = () => {
    target.revalidate();
    revalidate();
  };
  const rows = state.kind === "data" ? state.data : [];
  const stale =
    state.kind === "data"
      ? getStaleProps({
          updatedAt,
          widget: "needs-attention",
          label: state.target.label,
          refreshFailed: state.refreshFailed,
        })
      : undefined;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={target.isLoading || isLoading || state.kind === "loading"}
      actions={
        <CardActions state={state} onReload={reload}>
          {okTarget && <OpenInDashboardAction title="Open Dashboard" url={dashboardUrl(okTarget, "")} />}
          <OpenCommandAction title="View Charges" command="charges" />
        </CardActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyStateProps(
          state,
          state.kind === "data"
            ? {
                title: "All Clear",
                subtitle: `${state.target.label}: no open disputes, failed payouts or past-due subscriptions`,
              }
            : { title: "Needs Attention", subtitle: "Loading…" },
        )}
      />
      {state.kind === "data" && rows.length > 0 && (
        <Widget.List.Item
          id="account"
          title={state.target.label}
          subtitle={formatAttentionCount(rows)}
          icon={{
            value: {
              source: Icon.Building,
              tintColor: state.target.environment === "test" ? Color.Orange : Color.SecondaryText,
            },
            tooltip: stale?.tooltip ?? state.target.label,
          }}
          accessories={[
            ...(state.target.environment === "test" ? [{ text: { value: "Test Mode", color: Color.Orange } }] : []),
            ...(stale?.isStale ? [{ icon: Icon.Clock, text: "Outdated" }] : []),
          ]}
          actions={
            <ActionPanel>
              <OpenInDashboardAction title="Open Dashboard" url={dashboardUrl(state.target, "")} />
            </ActionPanel>
          }
        />
      )}
      {state.kind === "data" &&
        rows.map((row) => (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            subtitle={row.subtitle}
            icon={{ value: { source: KIND_ICONS[row.kind], tintColor: TONE_COLORS[row.tone] }, tooltip: row.tooltip }}
            accessories={row.accessory ? [{ text: { value: row.accessory, color: TONE_COLORS[row.tone] } }] : []}
            actions={
              <ActionPanel>
                <OpenInDashboardAction
                  title={OPEN_TITLES[row.kind]}
                  url={dashboardUrl(state.target, row.path, row.query)}
                />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
