import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import { syncStatements } from "../components/MenuBarFooter";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { STORAGE_KEYS } from "../data/constants";
import { fetchClientInfo } from "../services/clientInfo";
import { loadRates } from "../services/rates";
import { getGroupsFreshness, readStatementGroups } from "../services/statementGroups";
import { readJson } from "../services/storage";
import { getEmptyState, getSyncProps, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import { CurrencyRate } from "../types";
import {
  classifyFlows,
  formatHryvnias,
  formatPlainHryvnias,
  getJarTitles,
  getStatistics,
  getStatisticsAccounts,
  resolvePeriod,
  resolveStatisticsAccountIds,
  toStatisticsFilters,
} from "../utils";

/**
 * This month's totals of "Show Statistics" for the token identified by `scope`, with the accounts and rows
 * switched on there, but only from the stored statements: a widget can't wait for monobank's statement rate limit.
 * The statements of every account and jar are read, so both sides of a transfer between the user's own accounts
 * are seen and it isn't counted as spending. The scope is part of the arguments, so Raycast's cache of one token's
 * totals is never shown for another token.
 */
async function loadSpending(scope: string) {
  const maxAge = takeWidgetMaxAge();
  // Before the filters, since a token of another person removes them (see `refreshClientInfo`).
  const loaded = await fetchClientInfo({ maxAge: maxAge.clientInfo });
  const filters = toStatisticsFilters(await readJson<unknown>(STORAGE_KEYS.statisticsFilters));
  const accounts = getStatisticsAccounts(loaded.clientInfo.accounts);
  const enabledAccountIds = resolveStatisticsAccountIds(accounts, filters.accountIds);

  let rates: CurrencyRate[] = [];
  try {
    ({ rates } = await loadRates(maxAge.rates));
  } catch (error) {
    // Rates only convert the accounts in other currencies, which are left out without them.
    console.error(error);
  }

  const now = new Date();
  const jarTitles = getJarTitles(loaded.clientInfo);
  const groups = await readStatementGroups(
    [...accounts, ...loaded.clientInfo.jars],
    resolvePeriod({ preset: "thisMonth" }, now),
    jarTitles,
    now.getTime(),
  );
  const flows = classifyFlows(groups, { rates, jarTitles });
  const { totals, isApproximate } = getStatistics(groups, flows, {
    enabledAccountIds,
    excluded: filters.excluded,
    rates,
  });

  return {
    totals: { expenses: totals.expenses, income: totals.income, savings: totals.savings },
    isApproximate,
    month: now.toLocaleDateString("en-GB", { month: "short" }),
    hasAccounts: enabledAccountIds.size > 0,
    // Of the accounts counted: the others only tell own transfers apart.
    ...getGroupsFreshness(groups.filter((group) => enabledAccountIds.has(group.account.id))),
    scope,
  };
}

const stats = [
  { id: "expenses", title: "Spent" },
  { id: "income", title: "Income" },
  { id: "savings", title: "Saved" },
] as const;

export default function Spending() {
  const { token } = getPreferenceValues<Preferences.Widgets.Spending>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadSpending, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached totals can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;
  // No account is switched on, or none of them was ever synced: zeros would read as a month without spending.
  // With only some synced, their totals show, marked as out of date.
  const isEmpty = !data?.hasAccounts || !data.syncedAt;

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          {!!data && isEmpty && <Action title="Sync Statements" icon={Icon.ArrowClockwise} onAction={syncStatements} />}
          <OpenCommandAction title="Open Statistics" command="statistics" />
          {!isEmpty && <Action title="Sync Statements" icon={Icon.ArrowClockwise} onAction={syncStatements} />}
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Spending",
          empty: data?.hasAccounts
            ? { title: "No Statement History Yet", subtitle: "Sync statements to see your spending" }
            : { title: "No Accounts Counted", subtitle: "Choose them in Show Statistics" },
        })}
      />
      {data &&
        !isEmpty &&
        stats.map(({ id, title }) => {
          const amount = data.totals[id];
          const sync = getSyncProps(data);
          const note = data.isApproximate ? `${sync.tooltip} · at today's rates` : sync.tooltip;
          return (
            <Widget.Stats.Item
              key={id}
              id={id}
              // The month is in every title: a narrow card shows one of them at a time.
              title={`${title} · ${data.month}`}
              value={formatHryvnias(amount)}
              isStale={sync.isStale}
              tooltip={note}
              actions={
                <ActionPanel>
                  <OpenCommandAction title="Open Statistics" command="statistics" />
                  <Action.CopyToClipboard title="Copy Amount" content={formatPlainHryvnias(amount)} />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.Stats>
  );
}
