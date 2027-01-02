import { useEffect, useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { aggregateMatchesSession, type AggregateSnapshot } from "../lib/aggregate";
import { getAggregateSnapshot } from "../lib/herdr";
import { getRefreshIntervalMs } from "../lib/preferences";
import { useSelectedSession } from "./use-herdr-snapshot";

/**
 * The aggregate dashboard snapshot: Local plus every enabled saved machine.
 * One unreachable machine is represented in `errors` and does not take down
 * the other machines' rows. The selected local session is part of the cache
 * key, so a previous session's rows can never be shown or acted on.
 */
export function useAggregateSnapshot() {
  const selected = useSelectedSession();
  const localSession = selected.data;
  const abortable = useRef<AbortController>(null);
  const result = useCachedPromise(
    async (session: string | undefined): Promise<AggregateSnapshot> =>
      getAggregateSnapshot(abortable.current?.signal, session),
    [localSession],
    { keepPreviousData: true, abortable, execute: localSession !== undefined },
  );
  const interval = getRefreshIntervalMs();

  useEffect(() => {
    const timer = setInterval(() => {
      void selected.revalidate();
      void result.revalidate();
    }, interval);
    return () => clearInterval(timer);
  }, [interval, result.revalidate, selected.revalidate]);

  // `keepPreviousData` retains the prior key's value while a new session loads.
  // Require the local target to match the session this render resolved.
  const data =
    localSession !== undefined && aggregateMatchesSession(result.data, localSession) ? result.data : undefined;
  const errors = data?.errors ?? [];
  const firstError = errors[0];
  const error =
    result.error ??
    selected.error ??
    (data && data.snapshots.length === 0 && firstError
      ? // Preserve the original HerdrError so stopped-session views and codes
        // survive the aggregate boundary.
        (firstError.cause ?? new Error(firstError.error))
      : undefined);
  return {
    ...result,
    data,
    targets: data?.targets ?? [],
    errors,
    isLoading: selected.isLoading || result.isLoading || (data === undefined && !error),
    error,
  };
}
