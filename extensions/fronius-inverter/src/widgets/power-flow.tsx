import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchPowerFlowRealtimeData, normalizeBaseUrlOrUndefined } from "../api";
import { powerFlowStats } from "../power-flow-stats";

async function readStats(baseUrl: string) {
  const response = await fetchPowerFlowRealtimeData(baseUrl);
  return { stats: powerFlowStats(response.Body.Data.Site), timestamp: response.Head.Timestamp };
}

export default function PowerFlow() {
  const baseUrl = normalizeBaseUrlOrUndefined(getPreferenceValues<Preferences>().baseUrl ?? "");
  const { data, error, isLoading, revalidate } = useCachedPromise(readStats, [baseUrl ?? ""], {
    execute: Boolean(baseUrl),
    onError: () => {},
  });
  const time = Date.parse(data?.timestamp ?? "");
  const isStale = Boolean(error) || !Number.isFinite(time) || Date.now() - time > 10 * 60_000;
  const tooltip = Number.isFinite(time)
    ? `Measured ${new Date(time).toLocaleString()}`
    : "Measurement time unavailable";
  return (
    <Widget.Stats
      isLoading={Boolean(baseUrl) && isLoading}
      actions={
        <ActionPanel>
          {baseUrl && (
            <Action
              title="Open Fronius Dashboard"
              icon={Icon.AppWindow}
              onAction={() => launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
            />
          )}
          {baseUrl && <Action title="Refresh Readings" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          <Action title="Configure Inverter" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={!baseUrl ? "Set the inverter URL" : error ? "Inverter unavailable" : "No power readings"}
        subtitle={
          !baseUrl
            ? "Open extension preferences"
            : error
              ? "Check the local network and retry"
              : "Check the inverter dashboard"
        }
      />
      {baseUrl &&
        data?.stats.map((stat) => (
          <Widget.Stats.Item
            key={stat.title}
            {...stat}
            {...(stat.fraction !== undefined ? { color: Color.Green } : {})}
            isStale={isStale}
            tooltip={tooltip}
          />
        ))}
    </Widget.Stats>
  );
}
