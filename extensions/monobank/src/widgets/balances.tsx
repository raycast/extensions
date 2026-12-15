import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getTokenError, getTokenFingerprint } from "../api/monobank";
import { openCommand } from "../components/MenuBarFooter";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { shortcuts } from "../data/shortcuts";
import { fetchClientInfo } from "../services/clientInfo";
import { getDisplayNames } from "../services/format";
import { loadRates } from "../services/rates";
import { WIDGET_MAX_ITEMS, getEmptyState, getStaleProps, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import { Account } from "../types";
import {
  calculateTotal,
  compareAccountsByType,
  formatAmount,
  formatHryvnias,
  formatPlainAmount,
  isAccount,
} from "../utils";

/**
 * The cards and FOP accounts of the token identified by `scope`, pinned ones first, in their pinned order, then
 * the rest as "Show Accounts" lists them, with the total of all accounts and jars in UAH. Without rates there's no
 * total. The scope is part of the arguments, so Raycast's cache of one token's balances is never shown for another
 * token.
 */
async function loadBalances(scope: string) {
  const maxAge = takeWidgetMaxAge();
  const loaded = await fetchClientInfo({ maxAge: maxAge.clientInfo });
  const names = getDisplayNames(loaded.items);
  const accounts = loaded.items.filter(isAccount);
  const pinned = loaded.pinnedIds
    .map((id) => accounts.find((account) => account.id === id))
    .filter((account): account is Account => !!account);
  const others = accounts.filter((account) => !pinned.includes(account)).sort(compareAccountsByType);

  let total: number | undefined;
  if (loaded.items.length) {
    try {
      const { rates } = await loadRates(maxAge.rates);
      total = calculateTotal(loaded.items, rates);
    } catch (error) {
      // Rates only add the total.
      console.error(error);
    }
  }

  return {
    // Only what the card shows, so the cached data stays small.
    accounts: [...pinned, ...others].slice(0, WIDGET_MAX_ITEMS).map((account) => ({
      id: account.id,
      name: names.get(account.id) ?? account.title,
      balance: account.balance,
      currency: account.currency,
    })),
    total,
    updatedAt: loaded.updatedAt,
    scope,
  };
}

export default function Balances() {
  const { token, showTotal } = getPreferenceValues<Preferences.Widgets.Balances>();
  const scope = getTokenFingerprint(token);
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadBalances, [scope], { onError: logLoadError });
  const tokenError = getTokenError(error);
  // Without a token monobank accepts, cached balances can't be confirmed to belong to the user.
  const data = !tokenError && loaded?.scope === scope ? loaded : undefined;

  const stale = getStaleProps(data?.updatedAt);
  const total = showTotal ? data?.total : undefined;
  const accounts = (data?.accounts ?? []).slice(0, total === undefined ? WIDGET_MAX_ITEMS : WIDGET_MAX_ITEMS - 1);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <WidgetActions tokenError={tokenError} revalidate={revalidate}>
          <OpenCommandAction title="Open Accounts" command="accounts" />
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          tokenError,
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Balances",
          empty: { title: "No Accounts" },
        })}
      />
      {total !== undefined && (
        <Widget.Stats.Item
          id="total"
          title="Total"
          value={formatHryvnias(total)}
          isStale={stale.isStale}
          tooltip={stale.tooltip ?? "All your accounts and jars, in UAH at monobank's rates"}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Total" content={total.toFixed(2)} shortcut={shortcuts.copyTotal} />
              <OpenCommandAction title="Open Accounts" command="accounts" />
            </ActionPanel>
          }
        />
      )}
      {accounts.map((account) => (
        <Widget.Stats.Item
          key={account.id}
          id={account.id}
          title={account.name}
          value={formatAmount(account.balance, account.currency)}
          {...stale}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Balance"
                content={formatPlainAmount(account.balance, account.currency)}
                shortcut={shortcuts.copyBalance}
              />
              <Action
                title="Open Statement"
                icon={Icon.List}
                shortcut={shortcuts.viewStatement}
                onAction={() => openCommand("statement", { accountId: account.id })}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Stats>
  );
}
