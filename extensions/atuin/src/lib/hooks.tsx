import { Action, getPreferenceValues, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { findAtuin, SyncStatus, syncNow, syncStatus } from "./atuin";

export function preferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

/** Resolve the atuin binary; returns the error instead of throwing. */
export function useAtuinPath(): { atuinPath?: string; error?: Error } {
  const { atuinPath } = preferences();
  return useMemo(() => {
    try {
      return { atuinPath: findAtuin(atuinPath) };
    } catch (error) {
      return { error: error as Error };
    }
  }, [atuinPath]);
}

/**
 * Whether this Atuin is logged in to a sync server. Cached between launches,
 * because `atuin status` asks the server and takes a moment.
 */
export function useSyncStatus(atuinPath?: string) {
  const { data, revalidate, isLoading } = useCachedPromise((bin: string) => syncStatus(bin), [atuinPath ?? ""], {
    execute: Boolean(atuinPath),
    // A failure here should never get in the way of searching.
    onError: () => undefined,
  });
  return { status: data, revalidate, isLoading };
}

/** Sync is worth offering unless Atuin says it is not logged in. */
export function canSync(status?: SyncStatus): boolean {
  return status?.state === "logged-in" || status?.state === "unknown";
}

export function SyncAction(props: { atuinPath: string; onSynced: () => void }) {
  return (
    <Action
      title="Sync Now"
      icon={Icon.ArrowClockwise}
      shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
      onAction={async () => {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Syncing history" });
        try {
          const summary = await syncNow(props.atuinPath);
          toast.style = Toast.Style.Success;
          toast.title = "Synced";
          toast.message = summary;
          props.onSynced();
        } catch (error) {
          toast.hide();
          await showFailureToast(error, { title: "Sync failed" });
        }
      }}
    />
  );
}
