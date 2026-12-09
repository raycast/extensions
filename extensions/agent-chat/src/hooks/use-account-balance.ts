import { useEffect, useMemo, useState } from "react";
import {
  type AccountBalance,
  balanceCapability,
  getAccountBalance,
} from "../lib/account-balance";
import type { ChatConfig } from "../lib/model";

export type BalanceState =
  | { status: "unsupported" | "missing-key" | "loading" | "error" }
  | { status: "ready"; balance: AccountBalance };

/** Refresh independently of the stream, on account changes and settled attempts. */
export function useAccountBalance(
  { endpoint, apiKey }: ChatConfig,
  enabled: boolean,
  completedRequests: number,
) {
  const [revision, setRevision] = useState(0);
  const capability = balanceCapability({ endpoint, apiKey });
  const query = useMemo(
    () => ({ endpoint, apiKey, enabled, completedRequests, revision }),
    [endpoint, apiKey, enabled, completedRequests, revision],
  );
  const [resolved, setResolved] = useState<{
    query: typeof query;
    state: BalanceState;
  }>();

  useEffect(() => {
    if (!query.enabled || capability !== "supported") return;
    const controller = new AbortController();
    void getAccountBalance(query, controller.signal).then(
      (balance) => {
        if (!controller.signal.aborted)
          setResolved({ query, state: { status: "ready", balance } });
      },
      () => {
        if (!controller.signal.aborted)
          setResolved({ query, state: { status: "error" } });
      },
    );
    return () => controller.abort();
  }, [query, capability]);

  // Do not display results belonging to a previous account or refresh cycle,
  // even for the render before React runs the cleanup of the previous effect.
  const state: BalanceState =
    capability !== "supported"
      ? { status: capability }
      : resolved?.query === query && enabled
        ? resolved.state
        : { status: "loading" };
  return {
    state,
    refresh: () => setRevision((value) => value + 1),
    canRefresh: enabled && capability === "supported",
  };
}
