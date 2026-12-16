import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useState } from "react";
import { getUsage, type Usage } from "../usage";
import { usePolling } from "../use-polling";

export default function SystemUsage() {
  const [usage, setUsage] = useState<Usage>();
  const [failed, setFailed] = useState(false);

  usePolling(async () => {
    try {
      setUsage(await getUsage());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, 2000);

  const memory = usage && usage.memUsed / usage.memTotal;

  return (
    <Widget.Gauges
      isLoading={!usage && !failed}
      actions={
        <ActionPanel>
          <Action
            title="Show System Information"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "show-information", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="System usage unavailable" />
      {usage && memory !== undefined && (
        <>
          <Widget.Gauges.Item
            title="CPU"
            fraction={usage.cpu / 100}
            color={usageColor(usage.cpu / 100)}
            isStale={failed}
          />
          <Widget.Gauges.Item
            title="Memory"
            subtitle={`${toGB(usage.memUsed)} of ${toGB(usage.memTotal)} GB`}
            fraction={memory}
            color={usageColor(memory)}
            isStale={failed}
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
