import { usePromise } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import {
  type AccountBalance,
  balanceCapability,
  getAccountBalance,
} from "../lib/account-balance";
import type { ChatConfig } from "../lib/model";

export type BalanceState =
  | { status: "unsupported" | "missing-key" | "loading" | "error" }
  | { status: "ready"; balance: AccountBalance };

/** Refresh independently of the stream, without caching account data to disk. */
export function useAccountBalance(
  { endpoint, apiKey }: ChatConfig,
  enabled: boolean,
  completedRequests: number,
) {
  const [revision, setRevision] = useState(0);
  const controller = useRef<AbortController>(null);
  const capability = balanceCapability({ endpoint, apiKey });
  const query = useMemo(
    () => ({ endpoint, apiKey, enabled, completedRequests, revision }),
    [endpoint, apiKey, enabled, completedRequests, revision],
  );
  const canRefresh = enabled && capability === "supported";
  const { data } = usePromise(
    async (scope: typeof query) => {
      let state: BalanceState;
      try {
        if (!controller.current)
          throw new Error("Balance request was not initialized.");
        const balance = await getAccountBalance(
          scope,
          controller.current.signal,
        );
        state = { status: "ready", balance };
      } catch {
        state = { status: "error" };
      }
      return { scope, state };
    },
    [query],
    { execute: canRefresh, abortable: controller, onError: () => undefined },
  );

  // usePromise may retain previous data until revalidation. Compare the scope
  // before rendering, including the credential and each refresh cycle.
  const state: BalanceState =
    capability !== "supported"
      ? { status: capability }
      : data?.scope === query && canRefresh
        ? data.state
        : { status: "loading" };
  return {
    state,
    refresh: () => setRevision((value) => value + 1),
    canRefresh,
  };
}
