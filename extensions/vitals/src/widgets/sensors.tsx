import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { showHUD } from "@raycast/api";
import { tint } from "../lib/look";
import { Status } from "../lib/types";
import { openVitals, runVitals } from "../lib/vitals";
import { emptyFor, heatColor, useLive } from "../lib/widget";

/** Temperatures and fans as dials: how hot each part is, and how fast each fan spins of its most. */
export default function Sensors() {
  const { data: s, error, isLoading } = useLive<Status>(["status"], 3_000);
  const empty = !s
    ? emptyFor(error)
    : !s.temperatures && !s.fans?.length
      ? { title: "No sensors to read", subtitle: "Turn on Full System Metrics in Vitals" }
      : undefined;
  const stale = Boolean(error && s);
  const fans = async (words: string[], said: string) => {
    try {
      await runVitals(["fans", ...words]);
      await showHUD(said);
    } catch (caught) {
      await showHUD((caught as Error).message);
    }
  };
  const actions = (
    <ActionPanel>
      <Action title="Open Fans in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("fans")} />
      <Action
        title="Run Fans at Full Speed"
        icon={Icon.Wind}
        onAction={() => fans(["max"], "Fans at full speed for 15 minutes")}
      />
      <Action
        title="Set Fans to Automatic"
        icon={Icon.ArrowCounterClockwise}
        onAction={() => fans(["auto"], "Fans back to automatic")}
      />
    </ActionPanel>
  );
  const t = s?.temperatures;
  const heat = (id: string, title: string, celsius?: number) =>
    celsius === undefined ? null : (
      <Widget.Gauges.Item
        key={id}
        id={id}
        title={title}
        value={`${Math.round(celsius)}°C`}
        fraction={Math.min(1, celsius / 105)}
        color={heatColor(celsius, tint("temperature"))}
        isStale={stale}
        actions={actions}
      />
    );
  return (
    <Widget.Gauges isLoading={isLoading} variant={Widget.Gauges.Variant.Dial} actions={actions}>
      {empty && <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />}
      {heat("cpu", "CPU", t?.cpu_c)}
      {heat("gpu", "GPU", t?.gpu_c)}
      {(s?.fans ?? []).map((fan, index) => (
        <Widget.Gauges.Item
          key={`fan-${index}`}
          id={`fan-${index}`}
          title={(s?.fans?.length ?? 0) > 1 ? `Fan ${index + 1}` : "Fan"}
          value={fan.rpm ? `${(fan.rpm / 1000).toFixed(1)}k` : "Off"}
          subtitle={`${fan.rpm ?? 0} of ${fan.maximum_rpm ?? "–"} rpm · ${s?.fan_control?.mode ?? "automatic"}`}
          fraction={fan.maximum_rpm ? Math.min(1, (fan.rpm ?? 0) / fan.maximum_rpm) : 0}
          color={tint("fans")}
          isStale={stale}
          actions={actions}
        />
      ))}
      {heat("hottest", "Hottest", t?.hottest_c !== t?.cpu_c && t?.hottest_c !== t?.gpu_c ? t?.hottest_c : undefined)}
    </Widget.Gauges>
  );
}
