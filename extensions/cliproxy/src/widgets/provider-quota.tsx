import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { ApiError, connectionId, listAuthFiles, type AuthFile, type ConnectionId } from "../api";
import { providerIcon } from "../providerIcon";
import { providerInfo, providerTitle } from "../providers";
import type { QuotaResult } from "../quota";
import {
  isTimeout,
  loadAccountQuota,
  QUOTA_TIMEOUT,
  summarizeProviderQuota,
  type WidgetQuotaWindow,
} from "./quotaSummary";
import { canReuseSnapshot, useProviderSnapshot, type ProviderSnapshot } from "./providerSnapshot";
import { readHiddenProviders, watchProviderSelection } from "./providerSelection";

type WidgetPreferences = Preferences.Widgets.ProviderQuota;

function connectionErrorTitle(error: Error) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (isTimeout(error.message, status)) return "CLIProxyAPI timed out";
  return status === 401 ? "Invalid management key" : "Couldn't load providers";
}

export default function ProviderQuotaWidget() {
  const windowType = getPreferenceValues<WidgetPreferences>().quotaWindow === "5h" ? "5h" : "7d";
  const manualReload = useRef(false);
  const connection = connectionId();
  const [data, saveSnapshot] = useProviderSnapshot(connection);
  const { error, isLoading, revalidate } = usePromise(
    (connection: ConnectionId) => {
      const force = manualReload.current;
      manualReload.current = false;
      return loadProviders(connection, force, data);
    },
    [connection],
    {
      onData: saveSnapshot,
      onError: (error) => {
        if (data) saveSnapshot({ ...data, connectionError: connectionErrorTitle(error) });
      },
    },
  );
  useEffect(() => watchProviderSelection(revalidate), [revalidate]);
  const chooseProviders = (
    <Action
      title="Choose Providers"
      icon={Icon.Gear}
      onAction={() =>
        launchCommand({ name: "accounts", type: LaunchType.UserInitiated, context: { chooseWidgetProviders: true } })
      }
    />
  );
  const connectionError = error ? connectionErrorTitle(error) : data?.connectionError;
  const emptyState = connectionError
    ? {
        title: connectionError,
        subtitle: "Check the CLIProxyAPI connection settings or retry.",
      }
    : data?.accounts.length
      ? { title: "No providers selected", subtitle: "Choose which providers to show." }
      : { title: "No connected providers", subtitle: "Connect an account in CLIProxyAPI." };

  return (
    <Widget.Gauges
      variant={Widget.Gauges.Variant.Ring}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {connectionError && !data ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : data?.accounts.length && data.providers.length === 0 ? (
            chooseProviders
          ) : (
            <Action
              title="Open CLIProxyAPI Accounts"
              icon={Icon.List}
              onAction={() => launchCommand({ name: "accounts", type: LaunchType.UserInitiated })}
            />
          )}
          {data?.providers.length ? chooseProviders : null}
          {connectionError && data ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
          <Action
            title="Reload Quota"
            icon={Icon.ArrowClockwise}
            onAction={() => {
              manualReload.current = true;
              return revalidate();
            }}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...emptyState} />
      {data?.providers.map(({ provider, indices }) => (
        <ProviderGauge
          key={provider}
          provider={provider}
          connectionError={connectionError}
          quotas={indices.map((index) => {
            if (index === null) return null;
            const result = data.quotas[index];
            return connectionError ? { ...result, error: connectionError, errorStatus: undefined } : result;
          })}
          windowType={windowType}
        />
      ))}
    </Widget.Gauges>
  );
}

function ProviderGauge({
  provider,
  quotas,
  connectionError,
  windowType,
}: {
  provider: string;
  quotas: (QuotaResult | null)[];
  connectionError?: string;
  windowType: WidgetQuotaWindow;
}) {
  const { remaining, totalLeft, capacity, nextResetAt, staleSince, accountFailures, failure, partial } =
    summarizeProviderQuota(quotas, windowType);
  const resetDate = nextResetAt === undefined ? undefined : `↻ ${shortDate(nextResetAt)}`;
  const tooltip = [
    connectionError,
    staleSince !== undefined ? `Last known quota · ${exactDate(staleSince)}` : null,
    nextResetAt ? `Resets · ${exactDate(nextResetAt)}` : null,
    ...remaining.map((left, index) => {
      const issue = accountFailures[index];
      const detail = left === null ? (issue ?? "Quota unavailable") : `${Math.round(left)}% left`;
      const reason = left !== null && issue ? ` · ${issue}` : "";
      return `Account ${index + 1} · ${detail}${reason}`;
    }),
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <Widget.Gauges.Item
      id={provider}
      title={`${providerTitle(provider)} · ${windowType}`}
      value={capacity > 0 ? `${Math.round(totalLeft)}%/${capacity}%` : (failure ?? `No ${windowType} quota`)}
      subtitle={
        connectionError ??
        (accountFailures.includes("Timed out") ? "CLIProxyAPI timed out" : partial ? "Partial" : resetDate)
      }
      color={providerInfo(provider).color}
      fraction={capacity > 0 ? totalLeft / capacity : undefined}
      isStale={staleSince !== undefined}
      icon={providerIcon(provider)}
      tooltip={tooltip}
    />
  );
}

function shortDate(ms: number): string {
  const date = new Date(ms);
  const options: Intl.DateTimeFormatOptions =
    date.toDateString() === new Date().toDateString()
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric" };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function exactDate(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(ms);
}

async function loadProviders(
  connection: ConnectionId,
  force: boolean,
  previous?: ProviderSnapshot,
): Promise<ProviderSnapshot> {
  // Raycast ends widget runs after 30 seconds. Keep completed readings if a provider is slow.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<QuotaResult>((resolve) => {
    timer = setTimeout(() => resolve(QUOTA_TIMEOUT), 24_000);
  });
  try {
    const hiddenIds = await Promise.race([readHiddenProviders(), deadline]);
    if (!Array.isArray(hiddenIds)) throw new Error("Provider selection timed out");
    if (!force && previous && canReuseSnapshot(previous, hiddenIds)) return previous;

    const accounts = await Promise.race([listAuthFiles(connection), deadline]);
    if (!Array.isArray(accounts)) throw new Error("CLIProxyAPI timed out");
    const hidden = new Set(hiddenIds);
    const groups = new Map<string, AuthFile[]>();
    for (const account of accounts) {
      const provider = account.provider || "other";
      if (hidden.has(provider)) continue;
      const group = groups.get(provider);
      if (group) group.push(account);
      else groups.set(provider, [account]);
    }
    const sorted = [...groups].sort(([a], [b]) => providerTitle(a).localeCompare(providerTitle(b)));
    const quotas: ProviderSnapshot["quotas"] = {};
    const providers = await Promise.all(
      sorted.slice(0, 12).map(async ([provider, group]) => ({
        provider,
        indices: await Promise.all(
          group.map(async (account) => {
            const result = await Promise.race([loadAccountQuota(connection, account, force), deadline]);
            if (!result) return null;
            const cached = previous?.quotas[account.auth_index];
            quotas[account.auth_index] =
              result === QUOTA_TIMEOUT && cached?.quota
                ? { ...QUOTA_TIMEOUT, quota: cached.quota, fetchedAt: cached.fetchedAt }
                : result;
            return account.auth_index;
          }),
        ),
      })),
    );
    return { accounts, providers, quotas, hiddenIds, refreshedAt: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}
