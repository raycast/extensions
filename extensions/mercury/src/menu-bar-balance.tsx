import { useState } from "react";
import {
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchType,
  LocalStorage,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { fakerKey } from "@chrismessina/raycast-faker";
import { usePromise } from "@raycast/utils";
import { cashAccounts, loadLoginStates, LoginState } from "./balances";
import { formatCurrency, formatTime } from "./format";
import { readExcluded, setIncluded } from "./included";
import { MercuryAuthError, openCommand } from "./mercury";

const SHOW_BALANCE_KEY = "menu-bar-show-balance";

const INTERVAL_MS: Record<string, number> = {
  "10m": 10 * 60_000,
  "1h": 60 * 60_000,
  "12h": 12 * 60 * 60_000,
  "24h": 24 * 60 * 60_000,
};

interface MenuState {
  logins: LoginState[];
  showBalance: boolean;
  excluded: string[];
}

/**
 * Raycast wakes this command every 10 minutes (the manifest's fixed interval). Mercury is only
 * asked again once the saved balances are older than the "Refresh Every" preference, or when the
 * user picks Refresh.
 */
async function load(force: boolean): Promise<MenuState> {
  const { refreshInterval } = getPreferenceValues<Preferences.MenuBarBalance>();
  const maxAge = INTERVAL_MS[refreshInterval] ?? INTERVAL_MS["10m"];
  const logins = await loadLoginStates({ force, maxAge, importKey: true });
  // Read after the slow part, so a choice made while Mercury answers isn't undone on screen.
  const [showBalance, excluded] = await Promise.all([
    LocalStorage.getItem<boolean>(fakerKey(SHOW_BALANCE_KEY)),
    readExcluded(),
  ]);
  return { logins, showBalance: showBalance ?? false, excluded };
}

function compact(amount: number) {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export default function MenuBarBalance() {
  const [force, setForce] = useState(false);
  const {
    data: loaded,
    isLoading,
    revalidate,
  } = usePromise(load, [force], {
    onError: () => {},
    onData: () => setOverrides((current) => (Object.keys(current).length > 0 ? {} : current)),
  });
  // Toggles apply instantly, until the next load reads what was saved (other commands can change it too).
  const [overrides, setOverrides] = useState<Partial<Pick<MenuState, "excluded" | "showBalance">>>({});
  const data = loaded && { ...loaded, ...overrides };

  const excluded = new Set(data?.excluded ?? []);
  // Credit is never part of the total: it's money owed, not money held.
  const included = (id: string) => !excluded.has(id);
  const loginTotal = (state: LoginState) =>
    cashAccounts(state)
      .filter((account) => included(account.id))
      .reduce((sum, account) => sum + account.balance, 0);
  const total = (data?.logins ?? []).reduce((sum, state) => sum + loginTotal(state), 0);
  const updatedAt = (data?.logins ?? [])
    .map((state) => state.snapshot?.updatedAt)
    .filter((value): value is string => Boolean(value))
    .sort()[0];
  const failures = (data?.logins ?? []).filter((state) => state.error);
  const authFailures = failures.filter((state) => state.error instanceof MercuryAuthError);
  // Any failure that isn't a rejected token, or a Treasury that never answered, means some
  // balances couldn't refresh.
  const offline =
    failures.some((state) => !(state.error instanceof MercuryAuthError)) ||
    (data?.logins ?? []).some((state) => state.snapshot && state.snapshot.treasury === undefined);
  // A total missing an account would read as the whole balance, so show it only when complete.
  const complete =
    (data?.logins.length ?? 0) > 0 && (data?.logins ?? []).every((state) => state.snapshot?.treasury !== undefined);

  async function toggleAccount(id: string) {
    const next = await setIncluded(id, excluded.has(id));
    setOverrides((current) => ({ ...current, excluded: next }));
  }

  async function toggleShowBalance() {
    const next = !data?.showBalance;
    await LocalStorage.setItem(fakerKey(SHOW_BALANCE_KEY), next);
    setOverrides((current) => ({ ...current, showBalance: next }));
  }

  const openManageAccounts = () =>
    openCommand({ name: "view-transactions", type: LaunchType.UserInitiated }, "Couldn't open Manage Accounts");
  const openTransactions = (filter: string) =>
    openCommand(
      { name: "search-transactions", type: LaunchType.UserInitiated, context: { filter } },
      "Couldn't open transactions",
    );

  return (
    <MenuBarExtra
      icon={{
        source: "mercury-logo.svg",
        tintColor: authFailures.length > 0 ? Color.Orange : Color.PrimaryText,
      }}
      title={data?.showBalance && complete ? compact(total) : undefined}
      tooltip="Mercury balances"
      isLoading={isLoading}
    >
      {data?.logins.length === 0 && (
        <MenuBarExtra.Item title="Add a Mercury Account…" icon={Icon.Plus} onAction={openManageAccounts} />
      )}
      {authFailures.map(({ login, error }) => (
        <MenuBarExtra.Section key={`auth-${login.id}`}>
          <MenuBarExtra.Item
            title={`Mercury rejected the token for ${login.name}`}
            icon={{ source: Icon.Key, tintColor: Color.Red }}
          />
          <MenuBarExtra.Item title={error?.message ?? ""} />
          <MenuBarExtra.Item title="Update Token in Manage Accounts…" onAction={openManageAccounts} />
        </MenuBarExtra.Section>
      ))}
      {offline && (
        <MenuBarExtra.Item title="Couldn't reach Mercury" icon={{ source: Icon.Warning, tintColor: Color.Orange }} />
      )}
      {data?.logins.map((state) => {
        const { login, snapshot } = state;
        if (!snapshot) return null;
        const credit = snapshot.credit.filter((account) => account.status === "active");
        const rows = cashAccounts(state);
        const treasuryLoaded = snapshot.treasury !== undefined;
        return (
          <MenuBarExtra.Section
            key={login.id}
            title={treasuryLoaded ? `${login.name} · ${formatCurrency(loginTotal(state))}` : login.name}
          >
            {rows.map((row) => (
              <MenuBarExtra.Item
                key={row.id}
                title={row.title}
                subtitle={formatCurrency(row.balance)}
                onAction={() => (row.filter ? openTransactions(row.filter) : openManageAccounts())}
                alternate={
                  <MenuBarExtra.Item
                    title={row.title}
                    subtitle={formatCurrency(row.balance)}
                    icon={included(row.id) ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
                    tooltip={
                      included(row.id) ? "Included in the total and widgets" : "Not included in the total or widgets"
                    }
                    onAction={() => toggleAccount(row.id)}
                  />
                }
              />
            ))}
            {!treasuryLoaded && <MenuBarExtra.Item title="Treasury" subtitle="Not loaded yet" />}
            {credit.map((account) => (
              <MenuBarExtra.Item
                key={account.id}
                title="Mercury Credit"
                subtitle={`${formatCurrency(Math.abs(account.currentBalance))} owed`}
                tooltip="Credit is never part of the total"
                onAction={openManageAccounts}
              />
            ))}
          </MenuBarExtra.Section>
        );
      })}
      <MenuBarExtra.Section>
        {data && data.logins.length > 0 && (
          <MenuBarExtra.Item title="Hold ⌥ to choose which accounts count toward the total" />
        )}
        <MenuBarExtra.Item
          title={data?.showBalance ? "Hide Balance in Menu Bar" : "Show Balance in Menu Bar"}
          onAction={toggleShowBalance}
        />
        <MenuBarExtra.Item
          title="Search Transactions…"
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={() => openTransactions("all")}
        />
        <MenuBarExtra.Item
          title="Refresh"
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => (force ? revalidate() : setForce(true))}
        />
        {updatedAt && <MenuBarExtra.Item title={`Updated ${formatTime(updatedAt)}`} />}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Preferences…" onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
