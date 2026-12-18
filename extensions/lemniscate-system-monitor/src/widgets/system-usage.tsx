import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { getUsage } from "../usage";
import { usePolling } from "../use-polling";

export default function SystemUsage() {
  const { data, error, isLoading, revalidate } = usePolling(getUsage, 2000);
  const usage = error ? undefined : data; // never show old readings as current
  const memory = usage && usage.memUsed / usage.memTotal;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          <Action
            title="Show System Information"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "show-information", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't read system usage" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="System usage unavailable" />
      )}
      {usage && memory !== undefined && (
        <>
          <Widget.Gauges.Item title="CPU" fraction={usage.cpu / 100} color={usageColor(usage.cpu / 100)} />
          <Widget.Gauges.Item
            title="Memory"
            subtitle={`${toGB(usage.memUsed)} of ${toGB(usage.memTotal)} GB`}
            fraction={memory}
            color={usageColor(memory)}
          />
        </>
      )}
    </Widget.Gauges>
  );
}

function usageColor(fraction: number) {
  if (fraction >= 0.9) return Color.Red;
  if (fraction >= 0.75) return Color.Orange;
  return undefined;
}

function toGB(bytes: number) {
  return (bytes / 1024 ** 3).toFixed(1);
}
