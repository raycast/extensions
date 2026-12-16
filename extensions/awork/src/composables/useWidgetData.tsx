import { Action, Cache, Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { getTokens, refreshToken, client } from "./WebClient";
import { localDay } from "./TaskPayload";
import { lookupWidgetAccount, WidgetError, widgetSession, WidgetSession } from "./WidgetData";
import { Account, cachedAccount, prepareCache, readSnapshot, Snapshot, snapshotKey } from "./WidgetCache";
import { watchWidgetChanges } from "./WidgetChanges";

const cache = new Cache({ namespace: "awork-widgets", capacity: 512 * 1024 });

export function useWidgetData<T>(key: string, load: (session: WidgetSession, now: Date) => Promise<T>) {
  const [snapshot, setSnapshot] = useState<Snapshot<T>>();
  const [error, setError] = useState<WidgetError>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => watchWidgetChanges(key, refresh), [key]);
  useEffect(() => {
    const controller = new AbortController();
    const now = new Date();
    let disposed = false;
    let account: Account | undefined;
    setLoading(true);
    setSnapshot(undefined);

    // Check the credential currently held by Raycast, even when it has expired and
    // a network failure prevented a new widget session from being established.
    async function currentAccount(verifyRotation = false) {
      // Bound the entire verification, including reads from the credential store.
      const lookup = new AbortController();
      const signal = AbortSignal.any([controller.signal, lookup.signal]);
      let timer: ReturnType<typeof setTimeout> | undefined;
      async function read() {
        const tokens = await client.getTokens();
        if (!tokens) return;
        const cached = cachedAccount(cache, tokens.accessToken);
        if (cached || !verifyRotation) return cached;
        signal.throwIfAborted();
        const current = await lookupWidgetAccount(tokens.accessToken, signal).catch(() => undefined);
        // Don't show data if the user signs out or switches credentials mid-lookup.
        if ((await client.getTokens())?.accessToken === tokens.accessToken) return current;
      }
      try {
        return await Promise.race([
          read(),
          new Promise<undefined>((resolve) => {
            timer = setTimeout(() => resolve(undefined), 2000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        lookup.abort();
      }
    }
    function matches(current: Account) {
      return !account || (account.userId === current.userId && account.url === current.url);
    }
    async function fail(reason: unknown) {
      const failure = reason instanceof WidgetError ? reason : new WidgetError(0);
      let fallback: Snapshot<T> | undefined;
      try {
        if (failure.status === 401 || failure.status === 403) {
          if (!account || failure.status === 401) cache.clear();
          else cache.remove(snapshotKey(account, key));
        } else {
          const current = await currentAccount();
          if (!disposed && current && matches(current)) fallback = readSnapshot<T>(cache, current, key, new Date());
        }
      } catch {
        // Never reuse an unverified snapshot when local storage is unavailable.
      }
      if (disposed) return;
      setSnapshot(fallback);
      setError(failure);
      setLoading(false);
    }
    const timeout = setTimeout(() => {
      controller.abort();
      void fail(new WidgetError(408));
    }, 25000);
    async function run() {
      try {
        prepareCache(cache, now);
        const session = await widgetSession(controller.signal, cache);
        controller.signal.throwIfAborted();
        account = { userId: session.userId, url: session.url };
        const data = await load(session, now);
        const current = await currentAccount(true);
        controller.signal.throwIfAborted();
        if (!current || !matches(current) || localDay(new Date()) !== localDay(now)) throw new WidgetError(0);
        const result = { ...account, data, timestamp: Date.now() };
        cache.set(snapshotKey(account, key), JSON.stringify(result));
        setSnapshot(result);
        setError(undefined);
        setLoading(false);
      } catch (reason) {
        if (controller.signal.aborted) return;
        clearTimeout(timeout);
        await fail(reason);
      } finally {
        clearTimeout(timeout);
      }
    }
    void run();
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(refresh, Math.min(300000, nextDay.getTime() - now.getTime() + 50));
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
      clearTimeout(timeout);
    };
  }, [key, load, revision]);

  const signIn = async () => {
    try {
      if (await client.getTokens()) await refreshToken();
      else await getTokens();
      refresh();
    } catch {
      setError(new WidgetError(0));
    }
  };
  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />;
  const stale =
    error && snapshot
      ? `${error.message} · Last updated ${new Date(snapshot.timestamp).toLocaleTimeString()}`
      : undefined;
  const signInAction =
    !loading && error?.status === 401 ? (
      <Action title="Sign in to awork" icon={Icon.Person} onAction={signIn} />
    ) : undefined;
  const emptyState = (title: string, subtitle?: string) => (
    <Widget.EmptyState
      title={loading ? "Loading awork…" : (error?.message ?? title)}
      subtitle={
        loading
          ? undefined
          : error?.status === 401
            ? "Select to connect your account"
            : error && !snapshot
              ? "Select to retry"
              : (stale ?? subtitle)
      }
    />
  );
  return { snapshot, stale, emptyState, loading, refreshAction, signInAction };
}
