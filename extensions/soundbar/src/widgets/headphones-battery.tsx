import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { batteryParts, batteryText, chargeColor } from "../lib/look";
import { openMixer } from "../lib/soundbar";
import { Devices } from "../lib/types";
import { RetryAction, emptyFor, show } from "../lib/widget";

/** The battery of your headphones: each AirPod and the case, or one ring for each pair connected. */
export default function HeadphonesBatteryWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Devices>(["devices"], 30_000);
  const empty = (!data && emptyFor(error)) || {
    title: "No headphones connected",
    subtitle: "Their battery shows here when they are",
  };
  const stale = Boolean(error && data);
  const withBattery = (data?.outputs ?? []).filter((device) => batteryParts(device.battery).length);
  // The headphones the Mac plays on come first, and alone they get a ring for each part.
  const sorted = [
    ...withBattery.filter((device) => device.is_mac_output),
    ...withBattery.filter((device) => !device.is_mac_output),
  ];
  const actions = (
    <ActionPanel>
      <Action title="Switch Output Device" icon={Icon.Headphones} onAction={show("output")} />
      <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />
      <RetryAction onRetry={revalidate} />
    </ActionPanel>
  );
  const gauges =
    sorted.length === 1
      ? batteryParts(sorted[0].battery).map((part) => ({
          id: `${sorted[0].name}-${part.title}`,
          title: part.title === "Battery" ? sorted[0].name : part.title,
          percent: part.percent,
          tooltip: sorted[0].name,
        }))
      : sorted.slice(0, 12).map((device) => {
          const parts = batteryParts(device.battery);
          const worn = parts.filter((part) => part.title !== "Case");
          return {
            id: device.name,
            title: device.name,
            percent: Math.min(...(worn.length ? worn : parts).map((part) => part.percent)),
            tooltip: batteryText(device) ?? device.name,
          };
        });
  return (
    <Widget.Gauges isLoading={isLoading} variant={Widget.Gauges.Variant.Ring} actions={actions}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {gauges.map((gauge) => (
        <Widget.Gauges.Item
          key={gauge.id}
          id={gauge.id}
          title={gauge.title}
          value={`${Math.round(gauge.percent)}%`}
          fraction={Math.max(0, Math.min(1, gauge.percent / 100))}
          color={chargeColor(gauge.percent)}
          isStale={stale}
          tooltip={gauge.tooltip}
          actions={actions}
        />
      ))}
    </Widget.Gauges>
  );
}
