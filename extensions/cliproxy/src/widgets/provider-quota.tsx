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
import { loadAccountQuota, QUOTA_TIMEOUT, summarizeProviderQuota, type WidgetQuotaWindow } from "./quotaSummary";
import { readHiddenProviders, watchProviderSelection } from "./providerSelection";

type WidgetPreferences = Preferences.Widgets.ProviderQuota;

export default function ProviderQuotaWidget() {
  const windowType = getPreferenceValues<WidgetPreferences>().quotaWindow === "5h" ? "5h" : "7d";
  const manualReload = useRef(false);
  const { data, error, isLoading, revalidate } = usePromise(
    (connection: ConnectionId) => {
      const force = manualReload.current;
      manualReload.current = false;
      return loadProviders(connection, force);
    },
    [connectionId()],
    { onError: () => {} },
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
  const emptyState = error
    ? {
        title: error instanceof ApiError && error.status === 401 ? "Invalid management key" : "Couldn't load providers",
        subtitle: "Check the CLIProxyAPI connection settings or retry.",
      }
    : data?.hasAccounts
      ? { title: "No providers selected", subtitle: "Choose which providers to show." }
      : { title: "No connected providers", subtitle: "Connect an account in CLIProxyAPI." };

  return (
    <Widget.Gauges
      variant={Widget.Gauges.Variant.Ring}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : data?.hasAccounts && data.providers.length === 0 ? (
            chooseProviders
          ) : (
            <Action
              title="Open CLIProxyAPI Accounts"
              icon={Icon.List}
              onAction={() => launchCommand({ name: "accounts", type: LaunchType.UserInitiated })}
            />
          )}
          {!error && data?.providers.length ? chooseProviders : null}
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
      {!error &&
        data?.providers.map(({ provider, quotas }) => (
          <ProviderGauge key={provider} provider={provider} quotas={quotas} windowType={windowType} />
        ))}
    </Widget.Gauges>
  );
}

function ProviderGauge({
  provider,
  quotas,
  windowType,
}: {
  provider: string;
  quotas: (QuotaResult | null)[];
  windowType: WidgetQuotaWindow;
}) {
  const { remaining, totalLeft, capacity, nextResetAt, staleSince, accountFailures, failure, partial } =
    summarizeProviderQuota(quotas, windowType);
  const resetDate = nextResetAt === undefined ? undefined : `↻ ${shortDate(nextResetAt)}`;
  const tooltip = [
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
      subtitle={partial ? "Partial" : resetDate}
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

async function loadProviders(connection: ConnectionId, force: boolean) {
  // Raycast ends widget runs after 30 seconds. Keep completed readings if a provider is slow.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<QuotaResult>((resolve) => {
    timer = setTimeout(() => resolve(QUOTA_TIMEOUT), 24_000);
  });
  try {
    const loaded = await Promise.race([Promise.all([listAuthFiles(connection), readHiddenProviders()]), deadline]);
    if (!Array.isArray(loaded)) throw new Error("CLIProxyAPI took too long to respond");
    const [accounts, hiddenIds] = loaded;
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
    const providers = await Promise.all(
      sorted.slice(0, 12).map(async ([provider, accounts]) => ({
        provider,
        quotas: await Promise.all(
          accounts.map((account) => Promise.race([loadAccountQuota(connection, account, force), deadline])),
        ),
      })),
    );
    return { hasAccounts: accounts.length > 0, providers };
  } finally {
    clearTimeout(timer);
  }
}
