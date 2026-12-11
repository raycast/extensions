import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { defaultWorkingDirectory, FxUsageResponse, getFxPreferences, isFxNotInstalled, runFxJson } from "../lib/fx";

async function loadUsage() {
  const { fxPath, defaultWorkspace } = getFxPreferences();
  const usage = await runFxJson<FxUsageResponse>(fxPath, ["usage", "--json", "--period", "7d"], {
    cwd: defaultWorkingDirectory(defaultWorkspace),
  });
  if (!usage.totals) throw new Error("fx returned an unsupported usage response. Upgrade fx and try again.");
  return usage;
}

function formatCount(value?: number | null): string {
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value || 0);
}

function formatSpend(value?: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value && value < 1 ? 4 : 2,
  }).format(value || 0);
}

export default function Usage() {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadUsage);
  const totals = data?.totals;
  const stale = error
    ? { isStale: true, tooltip: `Could not refresh: ${error.message}` }
    : { isStale: false, tooltip: undefined };
  const failed = Boolean(error) && !data;

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Fx Usage"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "view-usage", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {totals ? (
        <>
          <Widget.Stats.Item id="spend" title="7-Day Spend" value={formatSpend(totals.spend)} {...stale} />
          <Widget.Stats.Item id="tokens" title="7-Day Tokens" value={formatCount(totals.total_tokens)} {...stale} />
          <Widget.Stats.Item
            id="requests"
            title="7-Day Requests"
            value={formatCount(totals.request_count)}
            {...stale}
          />
          <Widget.Stats.Item id="input" title="Input Tokens" value={formatCount(totals.input_tokens)} {...stale} />
          <Widget.Stats.Item id="output" title="Output Tokens" value={formatCount(totals.output_tokens)} {...stale} />
        </>
      ) : null}
      <Widget.EmptyState
        title={failed ? (isFxNotInstalled(error) ? "fx Not Found" : "Could Not Load Usage") : "No Usage Recorded"}
        subtitle={
          failed
            ? isFxNotInstalled(error)
              ? "Set the fx executable path in the extension preferences"
              : error?.message
            : undefined
        }
      />
    </Widget.Stats>
  );
}
