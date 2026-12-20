import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Icon, Image, LaunchType, LocalStorage, Widget } from "@raycast/api";
import { fakerKey } from "@chrismessina/raycast-faker";
import { usePromise } from "@raycast/utils";
import { CashAccount, cashAccounts, loadLoginStates, LoginState, readLoginStates, withTimeout } from "./balances";
import { formatCurrency, formatTime } from "./format";
import { loadClosings } from "./history";
import { readExcluded, readHidden, setHidden as saveHidden, TOTAL } from "./included";
import { log, MercuryAuthError, openCommand } from "./mercury";
import { Closings, DAY_MS } from "./trend";

/** Raycast starts a widget each time its card appears, so saved balances this recent are reused. */
const BALANCES_FRESH_MS = 10 * 60_000;
/** Raycast stops a run after 30 seconds. Balances get most of `RUN_MS`, history the rest, up to `HISTORY_BY_MS`. */
const RUN_MS = 26_000;
const HISTORY_BY_MS = 25_000;
const BALANCES_TIMEOUT_MS = 19_000;
/** How soon a visible card notices a choice made on another card or in another command. */
const SETTINGS_POLL_MS = 2_000;

interface Settings {
  excluded: string[];
  /** Account IDs, and `TOTAL`, whose balances are masked. */
  hidden: string[];
  /** The account a single-balance card shows, or `TOTAL`. */
  selected: string;
}

async function readSettings(selectionKey?: string): Promise<Settings> {
  const [excluded, hidden, selected] = await Promise.all([
    readExcluded(),
    readHidden(),
    selectionKey ? LocalStorage.getItem<string>(fakerKey(selectionKey)) : undefined,
  ]);
  return { excluded, hidden, selected: selected ?? TOTAL };
}

interface Loaded {
  states: LoginState[];
  closings: Closings;
}

interface Options {
  /** Where a card that shows one balance keeps which account it shows. */
  selectionKey?: string;
  withHistory?: boolean;
}

/** Saved balances at once, then fresh ones, with the choices that decide what a card shows. */
export function useWidgetData({ selectionKey, withHistory = false }: Options = {}) {
  const force = useRef(false);
  const [saved, setSaved] = useState<Loaded>();
  const [settings, setSettings] = useState<Settings>();

  async function load(): Promise<Loaded> {
    const startedAt = performance.now();
    const isForced = force.current;
    force.current = false;
    setSettings(await readSettings(selectionKey));
    const savedStates = await readLoginStates();
    const savedClosings = withHistory ? await loadClosings(savedStates, { force: false, savedOnly: true }) : {};
    setSaved({ states: savedStates, closings: savedClosings });

    // Yesterday's closing can't be worked out from a balance read before midnight UTC.
    const maxAge = withHistory ? Math.min(BALANCES_FRESH_MS, Date.now() % DAY_MS) : BALANCES_FRESH_MS;
    const states = await loadLoginStates({ force: isForced, maxAge, timeoutMs: BALANCES_TIMEOUT_MS });
    if (!withHistory) return { states, closings: {} };
    const timeoutMs = HISTORY_BY_MS - (performance.now() - startedAt);
    return { states, closings: await loadClosings(states, { force: isForced, savedOnly: false, timeoutMs }) };
  }

  const { data, isLoading, error, revalidate } = usePromise(() => withTimeout(load(), RUN_MS), [], {
    onError: (failure) => log.error("Couldn't load the widget", { reason: failure.message }),
  });

  useEffect(() => {
    const timer = setInterval(async () => {
      const next = await readSettings(selectionKey).catch(() => undefined);
      if (next) setSettings((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }, SETTINGS_POLL_MS);
    return () => clearInterval(timer);
  }, [selectionKey]);

  // Raycast keeps a visible card running, so it has to refresh itself. The extra seconds let the
  // balances this run fetched pass `BALANCES_FRESH_MS`, or the refresh would reuse them.
  useEffect(() => {
    const timer = setInterval(revalidate, BALANCES_FRESH_MS + 5_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const { states, closings } = data ?? saved ?? { states: [], closings: {} };
  const accounts = states.flatMap(cashAccounts).filter((account) => !settings?.excluded.includes(account.id));
  // Every balance is masked until the choice is read, so this card never draws a hidden one while loading.
  const isHidden = (id: string) => settings?.hidden.includes(id) ?? true;
  const selected = accounts.find((account) => account.id === settings?.selected);

  return {
    isLoading,
    error,
    states,
    closings,
    accounts,
    selected,
    /** The chosen account was excluded, closed, or removed. The card says so instead of showing the total. */
    isSelectionMissing: settings !== undefined && settings.selected !== TOTAL && !selected,
    isSelectionExcluded: settings?.excluded.includes(settings.selected) ?? false,
    isHidden,
    /** A total missing an account would read as the whole balance. */
    isComplete: states.length > 0 && states.every((state) => state.snapshot?.treasury !== undefined),
    // Saved balances are still being checked while loading, so nothing is called out of date yet.
    staleNote: (account?: CashAccount) =>
      isLoading
        ? undefined
        : staleNote(
            states.filter(({ login }) => !account || login.id === account.login.id),
            error,
          ),
    /** The balance of `id` (an account, or `TOTAL`), unless it's hidden. */
    money: (amount: number, id: string) => (isHidden(id) ? "$••••••" : formatCurrency(amount)),
    refresh: () => {
      force.current = true;
      return revalidate();
    },
    setHidden: async (ids: string[], hide: boolean) => {
      await saveHidden(ids, hide);
      setSettings(await readSettings(selectionKey));
    },
    select: async (id: string) => {
      if (selectionKey) await LocalStorage.setItem(fakerKey(selectionKey), id);
      setSettings(await readSettings(selectionKey));
    },
  };
}

export type WidgetData = ReturnType<typeof useWidgetData>;

/** "Last updated 9:12 AM", when a refresh failed or Treasury didn't answer the last one. */
function staleNote(states: LoginState[], runError?: Error): string | undefined {
  const oldest = states
    .filter(
      ({ error, snapshot }) =>
        snapshot && (runError || error || (snapshot.treasuryAt ?? snapshot.updatedAt) < snapshot.updatedAt),
    )
    .map(({ snapshot }) => [snapshot!.updatedAt, snapshot!.treasuryAt ?? snapshot!.updatedAt].sort()[0])
    .sort()[0];
  return oldest && `Last updated ${formatTime(oldest)}`;
}

const openManageAccounts = () =>
  openCommand({ name: "view-transactions", type: LaunchType.UserInitiated }, "Couldn't open Manage Accounts");

function openTransactions(account?: CashAccount) {
  // Treasury's entries live in Manage Accounts, not in Search Transactions.
  if (account && !account.filter) return openManageAccounts();
  return openCommand(
    { name: "search-transactions", type: LaunchType.UserInitiated, context: { filter: account?.filter ?? "all" } },
    "Couldn't open transactions",
  );
}

interface Problem {
  title: string;
  subtitle: string;
  fix: "manage" | "refresh" | "total";
}

/** Why a card has nothing to show, and what its first action does about it. */
export function problem(widget: WidgetData): Problem {
  const { states, accounts, isComplete, isSelectionMissing, isSelectionExcluded, error } = widget;
  if (error) return { title: "Couldn't load balances", subtitle: "Press Return to try again", fix: "refresh" };
  if (states.length === 0)
    return { title: "No Mercury account connected", subtitle: "Press Return to add one", fix: "manage" };
  const failed = states.filter((state) => state.error && !state.snapshot);
  const rejected = failed.find((state) => state.error instanceof MercuryAuthError);
  if (rejected)
    return {
      title: `Mercury rejected the token for ${rejected.login.name}`,
      subtitle: "Press Return to update it",
      fix: "manage",
    };
  if (failed.length > 0)
    return { title: "Couldn't reach Mercury", subtitle: "Press Return to try again", fix: "refresh" };
  // With no other account included, the total is empty too, so Return opens Manage Accounts instead.
  const toTotal = accounts.length > 0;
  if (isSelectionExcluded)
    return toTotal
      ? { title: "Account isn't included", subtitle: "Press Return to show the total", fix: "total" }
      : { title: "Account isn't included", subtitle: "Press Return to include it", fix: "manage" };
  if (!isComplete && (toTotal || isSelectionMissing))
    return {
      title: isSelectionMissing ? "Balance isn't ready" : "Total isn't ready",
      subtitle: "Treasury didn't answer",
      fix: "refresh",
    };
  if (isSelectionMissing)
    return toTotal
      ? { title: "Account isn't available", subtitle: "Press Return to show the total", fix: "total" }
      : { title: "Account isn't available", subtitle: "Press Return to choose another", fix: "manage" };
  return { title: "No accounts included", subtitle: "Press Return to choose some", fix: "manage" };
}

export function WidgetEmptyState({ widget }: { widget: WidgetData }) {
  if (widget.isLoading) return <Widget.EmptyState title="Loading balances…" />;
  const { title, subtitle } = problem(widget);
  return <Widget.EmptyState title={title} subtitle={subtitle} />;
}

/** What a single-balance card shows: the chosen account, or the total once every part of it is known. */
export function shownBalance(widget: WidgetData) {
  const { selected, isSelectionMissing, accounts, isComplete, states } = widget;
  if (selected)
    return { id: selected.id, title: accountTitle(selected, states), balance: selected.balance, accounts: [selected] };
  if (isSelectionMissing || !isComplete || accounts.length === 0) return undefined;
  return {
    id: TOTAL,
    title: "Total Balance",
    balance: accounts.reduce((sum, account) => sum + account.balance, 0),
    accounts,
  };
}

/** Every login's Treasury has the same name, so say whose it is when there's more than one login. */
export function accountTitle(account: CashAccount, states: LoginState[]) {
  return states.length > 1 && !account.filter ? `${account.title} · ${account.login.name}` : account.title;
}

/** Which login an account belongs to, when there's more than one. */
export function loginIcon(
  account: CashAccount,
  states: LoginState[],
): { value: Image.ImageLike; tooltip: string } | undefined {
  if (states.length < 2) return undefined;
  return { value: account.login.kind === "business" ? Icon.Building : Icon.Person, tooltip: account.login.name };
}

const visibilityIcon = (hidden: boolean) => (hidden ? Icon.Eye : Icon.EyeDisabled);

/**
 * A card's actions, in sections: open and copy what it shows, then choose what it shows, then
 * Refresh and Manage Accounts. On an empty card, its fix comes first.
 */
export function WidgetActions({
  widget,
  shown,
  account,
  canChoose = false,
  canHideEach = false,
}: {
  widget: WidgetData;
  /** The balance the actions are about. Undefined when the card shows its empty state. */
  shown?: { id: string; balance?: number; title: string };
  /** The account to search. Undefined searches every account. */
  account?: CashAccount;
  canChoose?: boolean;
  /** A Hide Balances submenu with each account, for a card that shows several. */
  canHideEach?: boolean;
}) {
  const { states, accounts, selected, isSelectionMissing, isHidden } = widget;
  const fix = !shown && !widget.isLoading ? problem(widget).fix : undefined;
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={widget.refresh} />;
  const manage = <Action title="Manage Accounts" icon={Icon.Gear} onAction={openManageAccounts} />;
  const showTotal = <Action title="Show Total Balance" icon={Icon.BankNote} onAction={() => widget.select(TOTAL)} />;
  const fixes = { refresh, manage, total: showTotal };
  const isTreasury = account !== undefined && !account.filter;
  // "All" covers the total too, so Hide All leaves no balance on any card.
  const allIds = [...accounts.map(({ id }) => id), TOTAL];
  const allHidden = allIds.length > 0 && allIds.every(isHidden);

  return (
    <ActionPanel>
      {fix && <ActionPanel.Section>{fixes[fix]}</ActionPanel.Section>}
      {shown && (
        <ActionPanel.Section>
          <Action
            title={isTreasury ? "Open Treasury" : "Search Transactions"}
            icon={isTreasury ? Icon.LineChart : Icon.MagnifyingGlass}
            onAction={() => openTransactions(account)}
          />
          {shown.balance !== undefined && (
            <Action.CopyToClipboard title="Copy Balance" content={formatCurrency(shown.balance)} />
          )}
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        {canChoose && accounts.length > 0 && (
          <ActionPanel.Submenu title="Choose Account" icon={Icon.BankNote}>
            <Action
              title="Total Balance"
              icon={selected || isSelectionMissing ? Icon.Circle : Icon.CheckCircle}
              onAction={() => widget.select(TOTAL)}
            />
            {accounts.map((option) => (
              <Action
                key={option.id}
                title={accountTitle(option, states)}
                icon={option.id === selected?.id ? Icon.CheckCircle : Icon.Circle}
                onAction={() => widget.select(option.id)}
              />
            ))}
          </ActionPanel.Submenu>
        )}
        {shown?.balance !== undefined && (
          <Action
            title={isHidden(shown.id) ? "Show Balance" : "Hide Balance"}
            icon={visibilityIcon(isHidden(shown.id))}
            onAction={() => widget.setHidden([shown.id], !isHidden(shown.id))}
          />
        )}
        {canHideEach && accounts.length > 0 && (
          <ActionPanel.Submenu title="Hide Balances" icon={Icon.EyeDisabled}>
            <Action
              title={allHidden ? "Show All" : "Hide All"}
              icon={visibilityIcon(allHidden)}
              onAction={() => widget.setHidden(allIds, !allHidden)}
            />
            {accounts.map((option) => (
              <Action
                key={option.id}
                title={`${isHidden(option.id) ? "Show" : "Hide"} ${accountTitle(option, states)}`}
                icon={visibilityIcon(isHidden(option.id))}
                onAction={() => widget.setHidden([option.id], !isHidden(option.id))}
              />
            ))}
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {fix !== "refresh" && refresh}
        {fix !== "manage" && manage}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
