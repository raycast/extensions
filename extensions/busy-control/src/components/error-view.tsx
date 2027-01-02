import { ActionPanel, Icon, List } from "@raycast/api";
import { toBusyError, type BusyErrorKind } from "../api/errors";
import { PreferencesAction, RefreshAction } from "./actions";

export const ERROR_ICONS: Partial<Record<BusyErrorKind, Icon>> = {
  config: Icon.Gear,
  password: Icon.Lock,
  auth: Icon.Lock,
  offline: Icon.WifiDisabled,
  timeout: Icon.WifiDisabled,
  unsupported: Icon.Download,
};

export function ErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const failure = toBusyError(error);
  const retry = <RefreshAction key="retry" title="Try Again" onRefresh={onRetry} />;
  const preferences = <PreferencesAction key="preferences" />;
  return (
    <List.EmptyView
      icon={ERROR_ICONS[failure.kind] ?? Icon.Warning}
      title={failure.title}
      description={failure.message}
      actions={<ActionPanel>{failure.needsPreferences ? [preferences, retry] : [retry, preferences]}</ActionPanel>}
    />
  );
}
