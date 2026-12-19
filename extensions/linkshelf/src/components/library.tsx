import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { ApiError, DASHBOARD, loadCollections, reportError } from "../services/api";

export const shortcut = (key: Keyboard.KeyEquivalent, shift = false): Keyboard.Shortcut => ({
  macOS: { key, modifiers: shift ? ["cmd", "shift"] : ["cmd"] },
  Windows: { key, modifiers: shift ? ["ctrl", "shift"] : ["ctrl"] },
});

export async function onLoadError(error: Error) {
  if (error.name !== "AbortError") await reportError(error);
}

export function useCollections(account: string, withTags = false) {
  const abortable = useRef<AbortController | null>(null);
  return useCachedPromise(
    (key: string, tags: boolean) => loadCollections(key, tags, abortable.current?.signal),
    [account, withTags],
    {
      execute: !!account,
      abortable,
      keepPreviousData: true,
      onError: onLoadError,
    },
  );
}

export function PreferencesList() {
  return (
    <List searchBarPlaceholder="Connect your LinkShelf account">
      <List.EmptyView
        icon={Icon.Key}
        title="Connect Your LinkShelf Account"
        description="In the LinkShelf dashboard, click your name → Integrations → Raycast. Select Generate, then Copy. Paste it into LinkShelf API Token in Extension Preferences."
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <WebAction />
          </ActionPanel>
        }
      />
    </List>
  );
}

export function WebAction() {
  return <Action.OpenInBrowser title="Open LinkShelf Dashboard" url={DASHBOARD} shortcut={shortcut("o", true)} />;
}
export function RefreshAction({ refresh }: { refresh: () => void }) {
  return (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
}
export function failureTitle(error: unknown) {
  return error instanceof ApiError && error.kind === "network" ? "LinkShelf Is Offline" : "Couldn’t Load Your Library";
}
