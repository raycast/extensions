import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { toTransaction } from "../api/mappers";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import { syncStatements } from "../components/MenuBarFooter";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { fetchClientInfo } from "../services/clientInfo";
import { getDisplayNames } from "../services/format";
import { readStoredStatement } from "../services/statement";
import { WIDGET_MAX_ITEMS, getEmptyState, getSyncProps, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import {
  HOLD_TOOLTIP,
  formatAmount,
  formatDate,
  formatDateTime,
  formatPlainAmount,
  formatShortAmount,
  formatTime,
  getJarTitles,
} from "../utils";

/**
 * The latest transactions of the account "Show Statement" opens by default (the first pinned one, else the first
 * UAH card), for the token identified by `scope`. They come from its stored statement: a widget can't wait for
 * monobank's statement rate limit. The scope is part of the arguments, so Raycast's cache of one token's
 * transactions is never shown for another token.
 */
async function loadRecentTransactions(scope: string) {
  const loaded = await fetchClientInfo({ maxAge: takeWidgetMaxAge().clientInfo });
  const account = loaded.defaultItem;
  if (!account) return { transactions: [], syncedAt: 0, scope };

  const statement = await readStoredStatement(account.id);
  const jarTitles = getJarTitles(loaded.clientInfo);
  return {
    account: { id: account.id, name: getDisplayNames(loaded.items).get(account.id) ?? account.title },
    // Newest first, and only what the card shows, so the cached data stays small.
    transactions: statement.items.slice(0, WIDGET_MAX_ITEMS).map((item) => {
      const { id, time, description, amount, currency, hold, category } = toTransaction(
        item,
        account.currency,
        jarTitles,
      );
      return { id, time, description, amount, currency, hold, icon: category.icon, category: category.name };
    }),
    syncedAt: statement.syncedAt,
    scope,
  };
}

export default function RecentTransactions() {
  const { token } = getPreferenceValues<Preferences.Widgets.RecentTransactions>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadRecentTransactions, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached transactions can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;
  const account = data?.account;
  const hasNoHistory = !!account && !data.syncedAt;
  const today = new Date().toDateString();
  const updated = data ? getSyncProps({ syncedAt: data.syncedAt, isPartial: false }).tooltip : undefined;

  function getEmpty() {
    if (!account) return { title: "No Accounts" };
    if (hasNoHistory) return { title: "No Statement History Yet", subtitle: "Sync statements to see transactions" };
    return { title: "No Transactions" };
  }

  const openStatement = account && (
    <OpenCommandAction title="Open Statement" command="statement" context={{ accountId: account.id }} />
  );
  const sync = <Action title="Sync Statements" icon={Icon.ArrowClockwise} onAction={syncStatements} />;

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          {hasNoHistory && sync}
          {openStatement}
          {!!data && !hasNoHistory && sync}
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Transactions",
          empty: getEmpty(),
        })}
      />
      {data?.transactions.map((transaction) => {
        const date = new Date(transaction.time * 1000);
        // A row cuts the title first to fit the accessories, so they're as short as they can be: the amount
        // without decimals when it's whole, and the time today, else the day. The full ones are in the tooltips.
        const amount = formatShortAmount(transaction.amount, transaction.currency);
        const details = [
          formatAmount(transaction.amount, transaction.currency, { signed: true }),
          transaction.hold && `Hold: ${HOLD_TOOLTIP}`,
          account?.name,
          updated,
        ];
        return (
          <Widget.List.Item
            key={transaction.id}
            id={transaction.id}
            icon={{ value: transaction.icon, tooltip: transaction.category }}
            title={transaction.description}
            accessories={[
              {
                text: {
                  value: transaction.amount > 0 ? `+${amount}` : amount,
                  color: transaction.amount > 0 ? Color.Green : undefined,
                },
                tooltip: details.filter(Boolean).join(" · "),
              },
              {
                text: date.toDateString() === today ? formatTime(transaction.time) : formatDate(date),
                tooltip: formatDateTime(transaction.time),
              },
            ]}
            actions={
              <ActionPanel>
                {openStatement}
                <Action.CopyToClipboard
                  title="Copy Amount"
                  content={formatPlainAmount(transaction.amount, transaction.currency)}
                />
                <Action.CopyToClipboard title="Copy Description" content={transaction.description} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
