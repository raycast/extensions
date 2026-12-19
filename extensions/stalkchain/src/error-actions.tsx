import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";
import { DASHBOARD_URL, StalkChainError } from "./api";

export function errorTitle(error: Error, fallback: string): string {
  if (error instanceof StalkChainError && error.status === 401) return "Invalid StalkChain API key";
  if (error instanceof StalkChainError && error.status === 402) return "Insufficient credits";
  return fallback;
}

export function ErrorActions({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const status = error instanceof StalkChainError ? error.status : undefined;
  return (
    <ActionPanel>
      {status === 401 && (
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      )}
      {status === 402 && error instanceof StalkChainError && (
        <Action.OpenInBrowser title="Add Credits" url={error.topupUrl ?? DASHBOARD_URL} />
      )}
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
      {status === 401 && <Action.OpenInBrowser title="Open Dashboard" url={DASHBOARD_URL} />}
      {status !== 401 && status !== 402 && (
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      )}
    </ActionPanel>
  );
}
