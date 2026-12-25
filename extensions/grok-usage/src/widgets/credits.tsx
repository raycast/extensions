import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatTimeUntil } from "../format";
import { fetchCreditUsage } from "../grok";

const VISIBLE_REFRESH_MS = 30_000;

export default function Credits() {
  const { data: usage, error, isLoading, revalidate } = useCachedPromise(fetchCreditUsage);

  // The manifest interval only runs while Raycast is hidden, so an open launcher needs its own timer.
  useEffect(() => {
    const timer = setInterval(revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const gauge = (percent: number) => ({
    fraction: percent / 100,
    isStale: Boolean(error),
    tooltip: error && `Couldn't refresh: ${error.message}`,
  });
  // Narrow cards drop the last gauges, so the most used products come first.
  const products = [...(usage?.products ?? [])].sort((a, b) => b.usedPercent - a.usedPercent);

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Grok Usage"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "usage", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Couldn't Load Grok Usage" subtitle={error?.message} />
      {usage && (
        <Widget.Gauges.Item
          title={formatTimeUntil(usage.resetsAt)}
          subtitle={`${usage.period} credits, resets ${usage.resetsAt.toLocaleString()}`}
          {...gauge(usage.usedPercent)}
        />
      )}
      {products.map((product) => (
        <Widget.Gauges.Item key={product.name} title={product.name} {...gauge(product.usedPercent)} />
      ))}
      {usage?.onDemandPercent !== undefined && (
        <Widget.Gauges.Item title="On-Demand" subtitle="of your spending cap" {...gauge(usage.onDemandPercent)} />
      )}
    </Widget.Gauges>
  );
}
