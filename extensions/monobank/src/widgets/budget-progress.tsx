import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import { syncStatements } from "../components/MenuBarFooter";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { readBudgetAccountIds, readBudgets } from "../services/budgets";
import { fetchClientInfo } from "../services/clientInfo";
import { getGroupsFreshness, readStatementGroups } from "../services/statementGroups";
import { WIDGET_MAX_ITEMS, getEmptyState, getSyncProps, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import {
  budgetStatusColors,
  formatBudgetPercentage,
  formatBudgetSummary,
  formatHryvnias,
  formatPlainHryvnias,
  formatSpentOfLimit,
  getBudgetMonth,
  getBudgetProgress,
  getJarTitles,
  resolveBudgetAccounts,
  resolvePeriod,
} from "../utils";

/**
 * How much of each budget is spent this month, for the token identified by `scope`, counted like "Show Budgets"
 * does, but only from the stored statements: a widget can't wait for monobank's statement rate limit. The scope is
 * part of the arguments, so Raycast's cache of one token's budgets is never shown for another token.
 */
async function loadBudgetProgress(scope: string) {
  // Before the budgets, since a token of another person removes them (see `refreshClientInfo`).
  const loaded = await fetchClientInfo({ maxAge: takeWidgetMaxAge().clientInfo });
  const [budgets, savedIds] = await Promise.all([readBudgets(), readBudgetAccountIds()]);
  const accounts = resolveBudgetAccounts(loaded.items, savedIds);

  const now = new Date();
  const preset = "thisMonth";
  const month = getBudgetMonth({ preset }, now)!;
  const groups = await readStatementGroups(
    accounts,
    resolvePeriod({ preset }, now),
    getJarTitles(loaded.clientInfo),
    now.getTime(),
  );
  const progress = getBudgetProgress(
    budgets,
    groups.map((group) => ({ accountId: group.account.id, transactions: group.transactions })),
    month,
    now,
  );

  return {
    // Only what the card shows, so the cached data stays small.
    budgets: progress.slice(0, WIDGET_MAX_ITEMS).map((item) => ({
      id: item.budget.id,
      name: item.budget.name,
      ratio: item.ratio,
      status: item.status,
      left: item.left,
      percentage: formatBudgetPercentage(item),
      spentOfLimit: formatSpentOfLimit(item),
      summary: formatBudgetSummary(item.budget, item, month),
    })),
    hasAccounts: accounts.length > 0,
    ...getGroupsFreshness(groups),
    scope,
  };
}

export default function BudgetProgress() {
  const { token } = getPreferenceValues<Preferences.Widgets.BudgetProgress>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadBudgetProgress, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached budgets can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;
  const freshness = data ? getSyncProps(data) : {};
  // Without accounts to count, or before any of them was synced, every budget would read as nothing spent.
  const hasNoHistory = !!data?.hasAccounts && !data.syncedAt;
  const budgets = data?.hasAccounts && !hasNoHistory ? data.budgets : [];

  function getEmpty() {
    if (!data?.budgets.length) return { title: "No Budgets", subtitle: "Create one in Show Budgets" };
    if (hasNoHistory) return { title: "No Statement History Yet", subtitle: "Sync statements to see your budgets" };
    return { title: "No Budget Accounts", subtitle: "Choose them in Show Budgets" };
  }
  const sync = <Action title="Sync Statements" icon={Icon.ArrowClockwise} onAction={syncStatements} />;

  return (
    <Widget.Gauges
      variant="dial"
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          {hasNoHistory && sync}
          <OpenCommandAction title="Open Budgets" command="budgets" />
          {!hasNoHistory && sync}
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Budgets",
          empty: getEmpty(),
        })}
      />
      {budgets.map((budget) => {
        const isOver = budget.left < 0;
        const left = isOver ? `over by ${formatHryvnias(-budget.left)}` : `${formatHryvnias(budget.left)} left`;
        // The titles of the same action in "Show Budgets".
        const copyLeft = { title: isOver ? "Copy Amount Over" : "Copy Amount Left" };
        return (
          <Widget.Gauges.Item
            key={budget.id}
            id={budget.id}
            title={budget.name}
            // A dial has room for about five characters: the rest is in the subtitle, which it shows on hover.
            value={budget.percentage}
            fraction={Math.min(budget.ratio, 1)}
            subtitle={`${budget.spentOfLimit} · ${left}`}
            color={budgetStatusColors[budget.status]}
            {...freshness}
            actions={
              <ActionPanel>
                <OpenCommandAction title="Open Budgets" command="budgets" />
                <Action.CopyToClipboard title="Copy Summary" content={budget.summary} />
                <Action.CopyToClipboard {...copyLeft} content={formatPlainHryvnias(Math.abs(budget.left))} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
