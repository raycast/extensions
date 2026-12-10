import { ActionPanel, Color, Icon } from "@raycast/api";
import type { ReactNode } from "react";
import type { CardState } from "@src/lib/widgets/card-state";
import { getStaleProps } from "@src/lib/widgets/stale";
import type { WidgetName } from "@src/lib/widgets/constants";
import type { StatColor, StatView } from "@src/lib/widgets/view";
import { dashboardUrl } from "@src/lib/widgets/dashboard";
import type { WidgetTarget } from "@src/lib/widgets/target";
import { ManageAccountsAction, OpenCommandAction, OpenInDashboardAction, ReloadAction } from "./widget-actions";

/**
 * The card-level action panel: what fixes a problem first (Manage Stripe Accounts or Reload), else `children`
 * (the first is what a click on the card runs), then Reload and Manage Stripe Accounts.
 */
export function CardActions(props: { state: CardState<unknown>; onReload: () => void; children?: ReactNode }) {
  const { state, onReload, children } = props;
  if (state.kind === "problem") {
    return (
      <ActionPanel>
        {state.action === "manage-accounts" ? <ManageAccountsAction /> : <ReloadAction onReload={onReload} />}
        {state.action === "manage-accounts" ? <ReloadAction onReload={onReload} /> : <ManageAccountsAction />}
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      {children}
      <ReloadAction onReload={onReload} />
      <ManageAccountsAction />
    </ActionPanel>
  );
}

/** The EmptyState text of a card: the problem, or `empty` when the card simply has nothing to show. */
export const getEmptyStateProps = (state: CardState<unknown>, empty: { title: string; subtitle?: string }) =>
  state.kind === "problem" ? { title: state.title, subtitle: state.subtitle } : empty;

/** Props shared by a stat built from a {@link StatView}: stale marking, tooltip naming the account, actions. */
const RING_COLORS: Record<StatColor, Color> = { green: Color.Green, red: Color.Red };

export const statProps = (options: {
  stat: StatView;
  target: Pick<WidgetTarget, "environment" | "accountId" | "label">;
  widget: WidgetName;
  updatedAt: number | undefined;
  refreshFailed: boolean;
  /** The command the card opens, e.g. "charges", offered after the stat's own Dashboard link. */
  command?: { name: string; title: string };
  stale?: boolean;
}) => {
  const { stat, target, widget, updatedAt, refreshFailed, command, stale } = options;
  const staleProps = getStaleProps({
    updatedAt,
    widget,
    label: target.label,
    refreshFailed: refreshFailed || !!stale || !!stat.stale,
    detail: stat.detail,
  });
  const link = stat.link;
  return {
    id: stat.id,
    title: stat.title,
    value: stat.value,
    ...(stat.ring ? { fraction: stat.ring.fraction, color: RING_COLORS[stat.ring.color] } : {}),
    ...staleProps,
    actions: (
      <ActionPanel>
        {link && "dashboardPath" in link && (
          <OpenInDashboardAction title={link.title} url={dashboardUrl(target, link.dashboardPath)} />
        )}
        {link && "command" in link && (
          <OpenCommandAction title="Manage Stripe Accounts" command={link.command} icon={Icon.Person} />
        )}
        {command && <OpenCommandAction title={command.title} command={command.name} />}
      </ActionPanel>
    ),
  };
};
