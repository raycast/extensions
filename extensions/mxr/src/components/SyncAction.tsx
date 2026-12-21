import { Action, Icon, Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { BridgeError } from "../bridge/client";
import { syncMailNow } from "../bridge/mail";
import { keyFor } from "./keys";
import { message } from "./previewed";

export interface SyncNow {
  syncing: boolean;
  run: () => Promise<void>;
}

export function useSyncNow(onSynced: () => void): SyncNow {
  const [syncing, setSyncing] = useState(false);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const latestOnSynced = useRef(onSynced);

  useEffect(() => {
    latestOnSynced.current = onSynced;
  });

  useEffect(() => {
    return () => {
      controller.current?.abort();
    };
  }, []);

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSyncing(true);
    const abort = new AbortController();
    controller.current = abort;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Syncing mail…" });
    try {
      const result = await syncMailNow({
        signal: abort.signal,
        onAccountSynced: () => {
          void latestOnSynced.current();
        },
      });
      if (result.outcome === "cancelled") {
        await toast.hide();
        return;
      }
      if (result.outcome !== "no_accounts") {
        void latestOnSynced.current();
      }
      if (result.outcome === "synced") {
        toast.style = Toast.Style.Success;
        toast.title = "Mail synced";
      } else if (result.outcome === "no_accounts") {
        toast.style = Toast.Style.Failure;
        toast.title = "No enabled accounts to sync";
      } else if (result.outcome === "still_running") {
        if (result.failures.length > 0) {
          toast.style = Toast.Style.Failure;
          toast.title = "Sync still running, some accounts failed";
          toast.message = result.failures.join(", ");
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Sync still running";
          toast.message = "mxr will keep syncing in the background.";
        }
      } else if (result.outcome === "partial") {
        toast.style = Toast.Style.Failure;
        toast.title = "Some accounts could not sync";
        toast.message = result.failures.join(", ");
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Sync failed";
        toast.message = result.failures.join(", ");
      }
    } catch (failure) {
      if (abort.signal.aborted) {
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Sync failed";
      toast.message =
        failure instanceof BridgeError &&
        !failure.remote &&
        (failure.status === 404 || failure.status === 405 || failure.status === 426)
          ? "Update mxr to the latest version to sync all accounts."
          : message(failure);
    } finally {
      if (controller.current === abort) controller.current = null;
      inFlight.current = false;
      if (!abort.signal.aborted) setSyncing(false);
    }
  }, []);

  return { syncing, run };
}

export function SyncAction({ sync }: { sync: SyncNow }) {
  return (
    <Action
      title="Sync Now"
      icon={Icon.ArrowClockwise}
      shortcut={keyFor("mail.sync")}
      onAction={() => void sync.run()}
    />
  );
}
