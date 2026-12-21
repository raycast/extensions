import { fakerKey } from "@chrismessina/raycast-faker";
import { LocalStorage } from "@raycast/api";
import { LoginState, Snapshot, withTimeout } from "./balances";
import { balancesLock, historyKey, withFileLock } from "./file-lock";
import { hasLogin, MercuryLogin } from "./logins";
import { getAllPages, log, toError, Transaction } from "./mercury";
import { bankClosings, Closings, recentDays, treasuryClosings } from "./trend";
import { getTreasuryTransactions } from "./treasury";

/** 30 days ago through today. */
const DAYS = 31;
/** Past days don't change, so this only limits how long a late-posted transaction can be missing. */
const HISTORY_FRESH_MS = 6 * 60 * 60_000;

/** One login's daily closing balances. Only balances are stored, never transactions. */
interface History {
  fetchedAt: number;
  days: string[];
  closings: Closings;
}

async function readHistory(login: MercuryLogin): Promise<History | undefined> {
  const raw = await LocalStorage.getItem<string>(fakerKey(historyKey(login.id)));
  return raw ? (JSON.parse(raw) as History) : undefined;
}

async function fetchHistory(login: MercuryLogin, snapshot: Snapshot, receivedAt: string): Promise<History> {
  const days = recentDays(DAYS);
  const [transactions, treasury] = await Promise.all([
    getAllPages<Transaction>(login.token, `/transactions?limit=1000&postedStart=${days[0]}`, "transactions"),
    Promise.all(
      (snapshot.treasury ?? []).map(
        async ({ id }) => [id, treasuryClosings(await getTreasuryTransactions(login, id, days[0]), days)] as const,
      ),
    ),
  ]);
  const closings = Object.fromEntries([
    ...snapshot.accounts.map(
      (account) =>
        [
          account.id,
          bankClosings(account, transactions, days, { start: snapshot.updatedAt, end: receivedAt }),
        ] as const,
    ),
    ...treasury,
  ]);
  return { fetchedAt: Date.now(), days, closings };
}

async function refreshHistory(login: MercuryLogin, snapshot: Snapshot, receivedAt: string): Promise<Closings> {
  const history = await fetchHistory(login, snapshot, receivedAt);
  // Under the balances lock, like a snapshot, so a login removed meanwhile isn't written back.
  await withFileLock(balancesLock(login.id), async () => {
    if (await hasLogin(login.id)) await LocalStorage.setItem(fakerKey(historyKey(login.id)), JSON.stringify(history));
  });
  return history.closings;
}

/**
 * Daily closing balances by account ID, for every login. Worked out from transactions and reused for
 * a few hours. With `savedOnly`, nothing is fetched. A login that fails or takes longer than
 * `timeoutMs` keeps its saved history, so it can't remove another login's.
 */
export async function loadClosings(
  states: LoginState[],
  options: { force: boolean; savedOnly: true } | { force: boolean; savedOnly: false; timeoutMs: number },
): Promise<Closings> {
  const today = recentDays(1)[0];
  const all = await Promise.all(
    states.map(async ({ login, snapshot }) => {
      const saved = await readHistory(login);
      const usable = saved?.days.length === DAYS && saved.days.at(-1) === today ? saved.closings : {};
      // A balance read on an earlier day misses what posted between the read and that day's end, so it can't give that day's closing.
      if (options.savedOnly || snapshot?.updatedAt.slice(0, 10) !== today || !snapshot.receivedAt) return usable;
      const complete = [...snapshot.accounts, ...(snapshot.treasury ?? [])].every(({ id }) => usable[id]);
      if (!options.force && complete && saved && Date.now() - saved.fetchedAt < HISTORY_FRESH_MS) return usable;

      try {
        return await withTimeout(refreshHistory(login, snapshot, snapshot.receivedAt), options.timeoutMs);
      } catch (error) {
        log.log("Balance history unavailable", { login: login.name, reason: toError(error).message });
        return usable;
      }
    }),
  );
  return Object.assign({}, ...all);
}
