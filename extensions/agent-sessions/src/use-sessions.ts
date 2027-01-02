import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocalStorage, showToast, Toast } from "@raycast/api";
import {
  cloudProviders,
  cloudReaders,
  type CloudProvider,
  type CloudSnapshot,
} from "./cloud-harnesses";
import { runCollector, type Snapshot } from "./collector";
import { displayStatus, groupSessions } from "./groups";
import {
  canClearSession,
  clearableReadSessions,
  dismissalPrefix,
  sessionResumed,
} from "./dismissals";
import { harnesses } from "./harnesses";
import { initialLoadPending, readLocalState } from "./refresh";
import { openAgent } from "./session-navigation";
import { statusOrder, type Session } from "./status";
import {
  hasUnreadResult,
  readResultPrefix,
  resultTimestamp,
  unreadSinceKey,
} from "./unread";

async function readStorage() {
  const saved = await LocalStorage.allItems<Record<string, number>>();
  if (saved[unreadSinceKey] === undefined) {
    const enabledAt =
      (await LocalStorage.getItem<number>(unreadSinceKey)) ?? Date.now() / 1000;
    await LocalStorage.setItem(unreadSinceKey, enabledAt);
    saved[unreadSinceKey] = enabledAt;
  }
  return saved;
}

export function useSessions() {
  const [data, setData] = useState<Snapshot>();
  const [cloud, setCloud] = useState<
    Partial<Record<CloudProvider, CloudSnapshot>>
  >({});
  const [error, setError] = useState<string>();
  const [loadingLocal, setLoadingLocal] = useState(true);
  const isLoading = initialLoadPending(loadingLocal, cloudProviders, cloud);
  const [stored, setStored] = useState<Record<string, number>>();
  const busy = useRef(false);
  const cloudBusy = useRef(new Set<CloudProvider>());
  const alive = useRef(true);
  const storageRevision = useRef(0);
  const refresh = useCallback(async () => {
    for (const provider of cloudProviders) {
      if (cloudBusy.current.has(provider)) continue;
      cloudBusy.current.add(provider);
      void Promise.resolve()
        .then(cloudReaders[provider])
        .catch(() => ({
          sessions: [],
          warning: `${harnesses[provider].label}: Could not reach the session API.`,
        }))
        .then((result) => {
          if (alive.current)
            setCloud((current) => ({ ...current, [provider]: result }));
        })
        .finally(() => cloudBusy.current.delete(provider));
    }
    if (busy.current) return;
    busy.current = true;
    try {
      const revision = storageRevision.current;
      const result = await readLocalState(runCollector, readStorage);
      if (alive.current) {
        if (result.stored && revision === storageRevision.current)
          setStored(result.stored);
        if (result.data) setData(result.data);
        setError(result.error);
      }
    } finally {
      busy.current = false;
      if (alive.current) setLoadingLocal(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = setInterval(() => void refresh(), 5_000);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, [refresh]);
  const cloudWarnings = cloudProviders.flatMap((provider) => {
    const message = cloud[provider]?.warning;
    return message ? [{ provider, message }] : [];
  });
  const observedSessions = useMemo(() => {
    const local = data?.sessions ?? [];
    const workbenchChildren = new Set(
      Object.keys(data?.workbenchParents ?? {}),
    );
    const workbenchIds = new Set([
      ...(data?.hiddenWorkbenchSessionIds ?? []),
      ...local.map((item) => item.linearSessionId),
    ]);
    const observations = [
      ...local.map((item) => ({ item, checkedAt: data?.checkedAt })),
      ...cloudProviders.flatMap((provider) => {
        const snapshot = cloud[provider];
        return (snapshot?.sessions ?? [])
          .filter(
            (item) =>
              !item.linearSessionId ||
              (!workbenchIds.has(item.linearSessionId) &&
                (!workbenchChildren.has(item.linearSessionId) ||
                  !canClearSession(item))),
          )
          .map((item) => ({ item, checkedAt: snapshot?.checkedAt }));
      }),
    ];
    const times = new Map(
      observations.map(({ item, checkedAt }) => [item.id, checkedAt]),
    );
    return groupSessions(
      observations.map(({ item }) => item),
      data?.workbenchParents,
    ).map((item) => ({ item, checkedAt: times.get(item.id) }));
  }, [data, cloud]);
  const sessions = (stored ? observedSessions : [])
    .filter(({ item }) => {
      const clearedAt = stored?.[dismissalPrefix + item.id];
      return clearedAt === undefined || sessionResumed(item, clearedAt);
    })
    .map(({ item }) => item)
    .sort(
      (a, b) =>
        statusOrder.indexOf(displayStatus(a)) -
          statusOrder.indexOf(displayStatus(b)) || b.updatedAt - a.updatedAt,
    );

  useEffect(() => {
    if (!stored) return;
    for (const { item, checkedAt } of observedSessions) {
      const key = dismissalPrefix + item.id;
      const clearedAt = stored[key];
      if (clearedAt === undefined || !sessionResumed(item, clearedAt)) continue;
      if (
        Math.max(
          checkedAt ?? 0,
          item.lastWorkAt || resultTimestamp(item) || 0,
        ) <= clearedAt
      )
        continue;
      void (async () => {
        // A different surface may have cleared this session again in the meantime.
        if ((await LocalStorage.getItem<number>(key)) !== clearedAt) return;
        await LocalStorage.removeItem(key);
        storageRevision.current++;
        if (alive.current) {
          setStored((current) => {
            if (current?.[key] !== clearedAt) return current;
            const next = { ...current };
            delete next[key];
            return next;
          });
        }
      })().catch(() => {});
    }
  }, [observedSessions, stored]);

  const clearSession = async (item: Session) => {
    const observation = observedSessions.find(
      ({ item: current }) => current.id === item.id,
    );
    if (!observation || !canClearSession(observation.item)) return false;
    const key = dismissalPrefix + item.id;
    // Use the observation time so work that starts after this snapshot is not lost.
    const clearedAt = Math.max(
      observation.checkedAt ?? Date.now() / 1000,
      observation.item.lastWorkAt || resultTimestamp(observation.item) || 0,
    );
    await LocalStorage.setItem(key, clearedAt);
    storageRevision.current++;
    if (alive.current) setStored((stored) => ({ ...stored, [key]: clearedAt }));
    return true;
  };
  const isUnread = (item: Session) =>
    stored !== undefined && hasUnreadResult(item, stored);

  const clearReadSessions = async () => {
    const candidates = stored ? clearableReadSessions(sessions, stored) : [];
    const results = await Promise.allSettled(candidates.map(clearSession));
    const count = results.filter(
      (result) => result.status === "fulfilled" && result.value,
    ).length;
    const failed = results.length - count;
    await showToast({
      style: failed ? Toast.Style.Failure : Toast.Style.Success,
      title: results.length
        ? `Cleared ${count} read session${count === 1 ? "" : "s"}`
        : "No read sessions to clear",
      message: failed ? `${failed} could not be cleared` : undefined,
    });
  };
  const markRead = async (item: Session) => {
    if (!isUnread(item)) return;
    const finishedAt = resultTimestamp(item);
    if (finishedAt === undefined) return;
    const key = readResultPrefix + item.id;
    try {
      const readAt = Math.max(
        finishedAt,
        (await LocalStorage.getItem<number>(key)) ?? 0,
      );
      await LocalStorage.setItem(key, readAt);
      storageRevision.current++;
      if (alive.current)
        setStored((current) => ({ ...current, [key]: readAt }));
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not mark session as read",
      });
    }
  };

  const openSession = async (item: Session, preferOrigin = true) => {
    await openAgent(item, preferOrigin);
    await markRead(item);
  };

  return {
    data,
    sessions,
    cloudWarnings,
    error,
    isLoading,
    refresh,
    clearSession,
    clearReadSessions,
    isUnread,
    markRead,
    openSession,
  };
}
