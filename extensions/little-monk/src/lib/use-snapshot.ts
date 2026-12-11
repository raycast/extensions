import { useCachedPromise } from "@raycast/utils";
import { useCallback, useEffect } from "react";
import { ApiError, clearSnapshotCache, fetchSnapshot } from "./api";
import { prefersNativeApp } from "./links";
import { getStoredAccessToken, signIn } from "./oauth";
import type { RaycastSnapshot } from "./types";

export type SnapshotStatus = "ready" | "signed_out" | "pro_required" | "error";

interface SnapshotLoadResult {
  snapshot: RaycastSnapshot | null;
  status: SnapshotStatus;
  errorMessage: string | null;
  useNativeApp: boolean;
}

export interface UseSnapshotOptions {
  /** Periodic refresh interval while visible (ms). Set to 0 to disable. */
  refreshIntervalMs?: number;
}

export interface UseSnapshotResult extends SnapshotLoadResult {
  isLoading: boolean;
  refresh: () => Promise<void>;
  signInAndRefresh: () => Promise<void>;
}

async function loadSnapshotState(): Promise<SnapshotLoadResult> {
  const nativePreferred = await prefersNativeApp();
  try {
    const token = await getStoredAccessToken();
    if (!token) {
      return { snapshot: null, status: "signed_out", errorMessage: null, useNativeApp: nativePreferred };
    }

    const fresh = await fetchSnapshot({ force: false, token });
    return { snapshot: fresh, status: "ready", errorMessage: null, useNativeApp: nativePreferred };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "unauthenticated") {
        return { snapshot: null, status: "signed_out", errorMessage: null, useNativeApp: nativePreferred };
      }
      if (error.code === "pro_required") {
        return { snapshot: null, status: "pro_required", errorMessage: error.message, useNativeApp: nativePreferred };
      }
      return { snapshot: null, status: "error", errorMessage: error.message, useNativeApp: nativePreferred };
    }
    return {
      snapshot: null,
      status: "error",
      errorMessage: error instanceof Error ? error.message : "Couldn't load Little Monk.",
      useNativeApp: nativePreferred,
    };
  }
}

/**
 * Shared snapshot loader backed by `useCachedPromise` from `@raycast/utils`.
 * - Suppresses automatic error toasts (`onError: () => {}`) so background widget loads never throw.
 * - Keeps visible widgets fresh on a timer with cleanup when unmounted.
 * - Never triggers interactive OAuth outside explicit user actions (`signInAndRefresh`).
 */
export function useSnapshot(options: UseSnapshotOptions = {}): UseSnapshotResult {
  const { refreshIntervalMs = 60_000 } = options;

  const { data, isLoading, revalidate } = useCachedPromise(loadSnapshotState, [], {
    keepPreviousData: true,
    onError: () => {},
  });

  useEffect(() => {
    if (refreshIntervalMs <= 0) return;
    const timer = setInterval(() => {
      clearSnapshotCache();
      void revalidate();
    }, refreshIntervalMs);
    return () => clearInterval(timer);
  }, [refreshIntervalMs, revalidate]);

  const refresh = useCallback(async () => {
    clearSnapshotCache();
    await revalidate();
  }, [revalidate]);

  const signInAndRefresh = useCallback(async () => {
    await signIn();
    clearSnapshotCache();
    await revalidate();
  }, [revalidate]);

  return {
    snapshot: data?.snapshot ?? null,
    status: data?.status ?? "ready",
    errorMessage: data?.errorMessage ?? null,
    useNativeApp: data?.useNativeApp ?? process.platform === "darwin",
    isLoading,
    refresh,
    signInAndRefresh,
  };
}
