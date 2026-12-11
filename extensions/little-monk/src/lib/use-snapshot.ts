import { useCallback, useEffect, useState } from "react";
import { ApiError, fetchSnapshot, readCachedSnapshot } from "./api";
import { prefersNativeApp } from "./links";
import { getStoredAccessToken, signIn } from "./oauth";
import type { RaycastSnapshot } from "./types";

export type SnapshotStatus = "ready" | "signed_out" | "pro_required" | "error";

export interface UseSnapshotResult {
  snapshot: RaycastSnapshot | null;
  status: SnapshotStatus;
  errorMessage: string | null;
  isLoading: boolean;
  useNativeApp: boolean;
  refresh: () => Promise<void>;
  signInAndRefresh: () => Promise<void>;
}

/**
 * Shared snapshot loader for widgets and commands.
 * - Never triggers interactive OAuth or toasts during automatic mount/refresh (required by Raycast widgets).
 * - Guarantees `isLoading` transitions to `false` on every success and error path so widgets never time out.
 */
export function useSnapshot(): UseSnapshotResult {
  const [snapshot, setSnapshot] = useState<RaycastSnapshot | null>(() => readCachedSnapshot());
  const [status, setStatus] = useState<SnapshotStatus>("ready");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [useNativeApp, setUseNativeApp] = useState<boolean>(process.platform === "darwin");

  const load = useCallback(async (options: { force?: boolean; token?: string } = {}) => {
    setIsLoading(true);
    try {
      const [nativePreferred, token] = await Promise.all([
        prefersNativeApp(),
        options.token ? Promise.resolve(options.token) : getStoredAccessToken(),
      ]);
      setUseNativeApp(nativePreferred);

      if (!token) {
        setSnapshot(null);
        setStatus("signed_out");
        setErrorMessage(null);
        return;
      }

      const fresh = await fetchSnapshot({ force: options.force, token });
      setSnapshot(fresh);
      setStatus("ready");
      setErrorMessage(null);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "unauthenticated") {
          setSnapshot(null);
          setStatus("signed_out");
          setErrorMessage(null);
        } else if (error.code === "pro_required") {
          setSnapshot(null);
          setStatus("pro_required");
          setErrorMessage(error.message);
        } else {
          setStatus("error");
          setErrorMessage(error.message);
        }
      } else {
        setStatus("error");
        setErrorMessage(error instanceof Error ? error.message : "Couldn't load Little Monk.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load({ force: false });
  }, [load]);

  const refresh = useCallback(async () => {
    await load({ force: true });
  }, [load]);

  const signInAndRefresh = useCallback(async () => {
    const token = await signIn();
    await load({ force: true, token });
  }, [load]);

  return {
    snapshot,
    status,
    errorMessage,
    isLoading,
    useNativeApp,
    refresh,
    signInAndRefresh,
  };
}
