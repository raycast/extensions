import { Cache } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { fetchFailure, showFailure, type PermissionNeed } from "./errors";
import { hasMore, rowCount, sectionsOf, type InboxSections, type MailboxChunk } from "./inbox-sections";
import { loadPage, nextPageAction } from "./paging";

import type { Session } from "./session";

const CACHE_NAMESPACE = "shipmail";

export function clearCache(): void {
  new Cache({ namespace: CACHE_NAMESPACE }).clear();
}

type SessionData<T> = {
  readonly data: T;
  readonly isLoading: boolean;
  readonly error: Error | undefined;
  readonly revalidate: () => void;
};

function sessionKey(session: Session, parts: readonly string[]): string {
  return JSON.stringify([session.userId, session.organization.id, ...parts]);
}

export function useDiskData<T>(
  session: Session,
  parts: readonly string[],
  load: () => Promise<T>,
  initial: T,
  need?: PermissionNeed | ((data: T) => PermissionNeed | undefined),
): SessionData<T> {
  const key = sessionKey(session, parts);
  const [data, setData] = useCachedState<T>(key, initial, { cacheNamespace: CACHE_NAMESPACE });
  const result = usePromise(async (cacheKey: string) => ({ cacheKey, value: await load() }), [key], {
    onData: (loaded) => {
      if (loaded.cacheKey === key) setData(loaded.value);
    },
    onError: fetchFailure(() => result.revalidate(), typeof need === "function" ? need(data) : need),
  });
  return { data, isLoading: result.isLoading, error: result.error, revalidate: result.revalidate };
}

export function useMemoryData<T>(
  session: Session,
  parts: readonly string[],
  load: () => Promise<T>,
  initial: T,
): SessionData<T> {
  const key = sessionKey(session, parts);
  const result = usePromise(async (cacheKey: string) => ({ cacheKey, value: await load() }), [key], {
    onError: fetchFailure(() => result.revalidate()),
  });
  const current = result.data?.cacheKey === key;
  const data = current && result.data ? result.data.value : initial;
  const awaitingNewKey = !current && result.error === undefined;
  const isLoading = result.isLoading || awaitingNewKey;
  return { data, isLoading, error: result.error, revalidate: result.revalidate };
}

type PagingState = {
  readonly key: string;
  readonly data: readonly MailboxChunk[] | null;
  readonly autoPages: number;
  readonly failed: boolean;
  readonly loading: boolean;
};

export function usePaging(
  key: string,
  first: readonly MailboxChunk[],
  options: {
    readonly ready: boolean;
    readonly scope: "inbox" | "search";
    readonly pageSize: number;
    readonly loadMore: (current: readonly MailboxChunk[]) => Promise<readonly MailboxChunk[]>;
    readonly need: PermissionNeed;
  },
): {
  readonly sections: InboxSections;
  readonly isLoading: boolean;
  readonly hasMore: boolean;
  readonly offer: "failed" | "more" | null;
  readonly loadMore: () => void;
  readonly reset: () => void;
} {
  const [state, setState] = useState<PagingState | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setState(null);
  }, [key]);
  const current = state?.key === key ? state : null;
  const data = current?.data ?? first;
  const sections = sectionsOf(data, options.scope);
  const more = hasMore(data);
  const failed = current?.failed ?? false;
  const isLoading = current?.loading ?? false;
  const autoPages = current?.autoPages ?? 0;
  const update = (change: Partial<Omit<PagingState, "key">>) =>
    setState((previous) => ({
      ...(previous?.key === key ? previous : { key, data: null, autoPages: 0, failed: false, loading: false }),
      ...change,
    }));
  const loadMore = () => {
    if (isLoading) return;
    update({ loading: true });
    loadPage(generation, () => options.loadMore(data))
      .then((page) => {
        if (page.stale) return;
        update({ data: page.value, failed: false, loading: false });
      })
      .catch((error: unknown) => {
        update({ failed: true, loading: false });
        return showFailure("Could not load more", error, options.need);
      });
  };
  const action = nextPageAction({
    rows: rowCount(sections),
    pageSize: options.pageSize,
    hasMore: more,
    automaticPages: autoPages,
    failed,
  });
  const fill = options.ready && !isLoading && action === "load";
  useEffect(() => {
    if (!fill) return;
    update({ autoPages: autoPages + 1 });
    loadMore();
  });
  return {
    sections,
    isLoading,
    hasMore: more,
    offer: !isLoading && action === "offer" ? (failed ? "failed" : "more") : null,
    loadMore,
    reset: () => {
      generation.current += 1;
      setState(null);
    },
  };
}
