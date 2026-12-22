import { useEffect, useRef, useState } from "react";
import { fakerKey } from "@chrismessina/raycast-faker";
import { LocalStorage } from "@raycast/api";
import { balancesLock, snapshotKey, withFileLock } from "./file-lock";
import { accountLabel } from "./format";
import { hasLogin, loadLogins, MercuryLogin, readLogins } from "./logins";
import {
  Account,
  CreditAccount,
  getAccounts,
  getCreditAccounts,
  getTreasuryAccounts,
  log,
  MercuryForbiddenError,
  toError,
  TreasuryAccount,
} from "./mercury";

/**
 * The last balances fetched for one Mercury login. Kept in LocalStorage (Raycast's encrypted
 * database) so lists open instantly and the menu bar works offline. Transactions are never
 * stored; they're fetched live.
 */
export interface Snapshot {
  accounts: Account[];
  credit: CreditAccount[];
  /** Undefined until Treasury has answered at least once. Mercury takes ~10 s to return it. */
  treasury?: TreasuryAccount[];
  /** When the request that fetched `treasury` started, so an older, slower one can't replace it. */
  treasuryAt?: string;
  /** When the request for `accounts` started. */
  updatedAt: string;
  /** When `accounts` arrived. Missing from snapshots saved by older versions. */
  receivedAt?: string;
}

export async function readSnapshot(loginId: string): Promise<Snapshot | undefined> {
  const raw = await LocalStorage.getItem<string>(fakerKey(snapshotKey(loginId)));
  return raw ? (JSON.parse(raw) as Snapshot) : undefined;
}

async function writeSnapshot(loginId: string, snapshot: Snapshot) {
  await LocalStorage.setItem(fakerKey(snapshotKey(loginId)), JSON.stringify(snapshot));
}

/** Saves in flight per login in this command, queued so they don't poll the file lock against each other. */
const saving = new Map<string, Promise<unknown>>();

/**
 * Write a snapshot unless the login was removed in the meantime (a Treasury response can arrive
 * ~10 s after Remove). `update` sees what's saved now and returns undefined to keep it, so an
 * older request can't overwrite a newer one. Returns the snapshot that is saved afterward.
 * Read, decide, and write happen inside a file lock, so the menu bar and an open list can't
 * interleave them.
 */
async function save(
  loginId: string,
  update: (saved?: Snapshot) => Snapshot | undefined,
): Promise<Snapshot | undefined> {
  const run = (saving.get(loginId) ?? Promise.resolve())
    .catch(() => {})
    .then(() =>
      withFileLock(balancesLock(loginId), async () => {
        if (!(await hasLogin(loginId))) return undefined;
        const saved = await readSnapshot(loginId);
        const next = update(saved);
        if (next) await writeSnapshot(loginId, next);
        return next ?? saved;
      }),
    );
  saving.set(loginId, run);
  try {
    return await run;
  } finally {
    if (saving.get(loginId) === run) saving.delete(loginId);
  }
}

/** Fetch accounts and credit (fast), then Treasury (slow), saving after each so neither waits on the other. */
export async function refreshSnapshot(
  login: MercuryLogin,
  onUpdate: (snapshot: Snapshot, part: "accounts" | "treasury") => void = () => {},
): Promise<Snapshot> {
  const startedAt = new Date().toISOString();
  const treasury = getTreasuryAccounts(login.token);
  // Awaited below; this stops a rejection from going unhandled if accounts fail first.
  treasury.catch(() => {});
  const [accounts, credit] = await Promise.all([getAccounts(login.token), getCreditAccounts(login.token)]);
  const fresh: Snapshot = { accounts, credit, updatedAt: startedAt, receivedAt: new Date().toISOString() };
  let snapshot =
    (await save(login.id, (saved) =>
      saved && saved.updatedAt > startedAt
        ? undefined
        : { ...fresh, treasury: saved?.treasury, treasuryAt: saved?.treasuryAt },
    )) ?? fresh;
  onUpdate(snapshot, "accounts");

  try {
    const treasuryAccounts = await treasury;
    snapshot = (await save(login.id, (saved) =>
      saved?.treasuryAt && saved.treasuryAt > startedAt
        ? undefined
        : { ...(saved ?? fresh), treasury: treasuryAccounts, treasuryAt: startedAt },
    )) ?? { ...snapshot, treasury: treasuryAccounts, treasuryAt: startedAt };
    onUpdate(snapshot, "treasury");
  } catch (error) {
    log.log("Treasury unavailable", { login: login.name, reason: toError(error).message });
    // A 403 means this organization has no Treasury. Any other failure keeps the newest saved value
    // (undefined if Treasury never answered), so a total never quietly drops Treasury, a newer
    // refresh's result isn't replaced, and the next refresh retries.
    const forbidden = error instanceof MercuryForbiddenError;
    snapshot = (await save(login.id, (saved) =>
      forbidden && !(saved?.treasuryAt && saved.treasuryAt > startedAt)
        ? { ...(saved ?? snapshot), treasury: [], treasuryAt: startedAt }
        : undefined,
    )) ?? { ...snapshot, treasury: forbidden ? [] : snapshot.treasury };
    onUpdate(snapshot, "treasury");
  }
  return snapshot;
}

export interface LoginState {
  login: MercuryLogin;
  snapshot?: Snapshot;
  error?: Error;
}

/** Every login given, with its saved balances. */
async function withSnapshots(logins: MercuryLogin[]): Promise<LoginState[]> {
  return Promise.all(logins.map(async (login) => ({ login, snapshot: await readSnapshot(login.id) })));
}

/** Every login with its saved balances, without asking Mercury. */
export const readLoginStates = async () => withSnapshots(await readLogins());

/**
 * Every login's balances for the menu bar and widgets, asking Mercury only for those older than
 * `maxAge` or missing Treasury. A login that can't be refreshed keeps its saved balances, with the error.
 */
export async function loadLoginStates(options: {
  force: boolean;
  maxAge: number;
  timeoutMs?: number;
  /** Import an API key saved by an old version. Widgets don't: several start at once, and could bring back a removed login. */
  importKey?: boolean;
}): Promise<LoginState[]> {
  return Promise.all(
    (await withSnapshots(await (options.importKey ? loadLogins() : readLogins()))).map(
      async ({ login, snapshot }): Promise<LoginState> => {
        const age = snapshot ? Date.now() - new Date(snapshot.updatedAt).getTime() : Infinity;
        if (!options.force && age < options.maxAge && snapshot?.treasury !== undefined) return { login, snapshot };
        try {
          const refresh = refreshSnapshot(login);
          return { login, snapshot: await (options.timeoutMs ? withTimeout(refresh, options.timeoutMs) : refresh) };
        } catch (error) {
          log.log("Balance refresh failed", { login: login.name, reason: toError(error).message });
          // Accounts may have been saved before Treasury timed out, so read again.
          return { login, snapshot: (await readSnapshot(login.id)) ?? snapshot, error: toError(error) };
        }
      },
    ),
  );
}

export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Mercury took too long to answer")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** One account that holds money. Credit isn't one: it's money owed. */
export interface CashAccount {
  id: string;
  login: MercuryLogin;
  /** Without the "Mercury" that starts Mercury's own account names. */
  title: string;
  balance: number;
  /** For Search Transactions. Treasury has none, since its entries aren't in that command. */
  filter?: string;
}

/** A login's active bank accounts, then Treasury. */
export function cashAccounts({ login, snapshot }: LoginState): CashAccount[] {
  return [
    ...(snapshot?.accounts ?? [])
      .filter((account) => account.status === "active")
      .map((account) => ({
        id: account.id,
        login,
        title: accountLabel(account).replace(/^Mercury\s+/i, ""),
        balance: account.currentBalance,
        filter: `${login.id}:${account.id}`,
      })),
    ...(snapshot?.treasury ?? [])
      .filter((account) => account.status === "active")
      .map((account) => ({ id: account.id, login, title: "Treasury", balance: account.currentBalance })),
  ];
}

export interface LoginBalances {
  snapshot?: Snapshot;
  isLoadingAccounts: boolean;
  isLoadingTreasury: boolean;
  error?: Error;
}

/**
 * Cached balances for every login, shown immediately, then refreshed in the background.
 * `refresh()` refetches everything.
 */
export function useBalances(logins: MercuryLogin[] | undefined) {
  const [balances, setBalances] = useState<Record<string, LoginBalances>>({});
  const [generation, setGeneration] = useState(0);
  // Effect dependencies live only in memory, so the token itself can detect an updated token.
  const loginKey = logins?.map((login) => `${login.id}:${login.token}`).join(",");
  const current = useRef(logins);
  current.current = logins;

  useEffect(() => {
    const list = current.current;
    if (!list) return;
    let cancelled = false;
    const update = (id: string, patch: Partial<LoginBalances>) => {
      if (!cancelled) setBalances((state) => ({ ...state, [id]: { ...state[id], ...patch } as LoginBalances }));
    };

    for (const login of list) {
      update(login.id, { isLoadingAccounts: true, isLoadingTreasury: true, error: undefined });
      // The cache read can resolve after the fresh accounts arrive, so it only fills an empty slot.
      readSnapshot(login.id).then((snapshot) => {
        if (!cancelled && snapshot)
          setBalances((state) =>
            state[login.id]?.snapshot ? state : { ...state, [login.id]: { ...state[login.id], snapshot } },
          );
      });
      refreshSnapshot(login, (snapshot, part) =>
        update(
          login.id,
          part === "accounts" ? { snapshot, isLoadingAccounts: false } : { snapshot, isLoadingTreasury: false },
        ),
      ).catch((error) => {
        log.error("Couldn't refresh balances", {
          login: login.name,
          reason: error instanceof Error ? error.message : String(error),
        });
        update(login.id, {
          error: toError(error),
          isLoadingAccounts: false,
          isLoadingTreasury: false,
        });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [loginKey, generation]);

  return { balances, refresh: () => setGeneration((value) => value + 1) };
}
