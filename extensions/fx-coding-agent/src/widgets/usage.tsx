import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { FxUsageResponse, isFxNotInstalled, isFxSignedOut, loadUsage } from "../lib/fx";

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

/** The model with the most tokens, without its provider prefix so the name fits the card. */
function topModel(usage: FxUsageResponse) {
  const [top] = (usage.models ?? [])
    .filter((entry) => entry.model && entry.totals?.total_tokens)
    .sort((a, b) => (b.totals?.total_tokens ?? 0) - (a.totals?.total_tokens ?? 0));
  if (!top?.model) return undefined;
  return { id: top.model, name: top.model.split("/").pop() || top.model, tokens: top.totals?.total_tokens };
}

export default function Usage() {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadUsage, ["7d"]);
  const signedOut = isFxSignedOut(error);
  // The hook keeps the last totals after an error. They can stand in for a failed refresh, but not once signed out.
  const totals = signedOut ? undefined : data?.totals;
  const hasUsage = Boolean(totals?.request_count || totals?.total_tokens || totals?.spend);
  const model = data && topModel(data);
  const status = (detail: string) => ({
    isStale: Boolean(error),
    tooltip: error ? `Could not refresh: ${error.message}` : detail,
  });

  let empty = { title: "No Recent Usage", subtitle: "fx usage from the last 7 days appears here" };
  if (error) {
    if (isFxNotInstalled(error)) {
      empty = { title: "fx Not Found", subtitle: "Set the fx executable path in the extension preferences" };
    } else if (signedOut) {
      empty = { title: "Signed Out of fx", subtitle: error.message };
    } else {
      empty = { title: "Could Not Load Usage", subtitle: error.message };
    }
  }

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
      {totals && hasUsage ? (
        <>
          <Widget.Stats.Item
            id="spend"
            title="7-Day Spend"
            value={formatSpend(totals.spend)}
            {...status("Spend in the last 7 days")}
          />
          <Widget.Stats.Item
            id="tokens"
            title="Tokens"
            value={formatCount(totals.total_tokens)}
            {...status(
              `${formatCount(totals.input_tokens)} input, ${formatCount(totals.output_tokens)} output in the last 7 days`,
            )}
          />
          <Widget.Stats.Item
            id="requests"
            title="Requests"
            value={formatCount(totals.request_count)}
            {...status("Requests in the last 7 days")}
          />
          {model ? (
            <Widget.Stats.Item
              id="model"
              title="Top Model"
              value={model.name}
              {...status(`${model.id}: ${formatCount(model.tokens)} tokens in the last 7 days`)}
            />
          ) : null}
        </>
      ) : null}
      <Widget.EmptyState {...empty} />
    </Widget.Stats>
  );
}
