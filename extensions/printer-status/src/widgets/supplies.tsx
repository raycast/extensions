import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { formatPercent, getSupplyGauges } from "../supply-gauges";
import { formatReadingTime, usePrinterReading } from "../use-printer-reading";

export default function SuppliesWidget() {
  const { data, error, isLoading, revalidate } = usePrinterReading();

  // Narrow cards leave the last gauges out, so put the supplies that need attention first.
  const gauges = data
    ? getSupplyGauges(data.stats).sort((a, b) => Number(b.needsAttention) - Number(a.needsAttention))
    : [];
  const staleNote = error && data ? `Printer offline, last read ${formatReadingTime(data.fetchedAt)}` : undefined;

  return (
    <Widget.Gauges
      variant="dial"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Printer Status"
            icon={Icon.Gauge}
            onAction={() => launchCommand({ name: "xerox", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.RotateClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Printer unreachable" : "No supply levels"}
        subtitle={error ? "Check that it is on and its IP address is correct" : undefined}
      />
      {gauges.map((gauge) => (
        <Widget.Gauges.Item
          key={gauge.id}
          title={gauge.title}
          subtitle={gauge.status}
          value={formatPercent(gauge.percent)}
          fraction={gauge.percent === null ? undefined : gauge.percent / 100}
          color={gauge.color}
          isStale={Boolean(staleNote)}
          tooltip={staleNote}
        />
      ))}
    </Widget.Gauges>
  );
}
