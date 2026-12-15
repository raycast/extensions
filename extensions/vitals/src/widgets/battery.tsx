import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { tint } from "../lib/look";
import { Status } from "../lib/types";
import { formatHours, formatWatts, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** The charge, how long it lasts, the battery's health and what the Mac draws. */
export default function BatteryWidget() {
  const { data: s, error, isLoading } = useLive<Status>(["status", "battery", "power"], 5_000);
  const b = s?.battery;
  const empty = !s
    ? emptyFor(error)
    : !b
      ? { title: "No battery", subtitle: "This Mac runs on mains power" }
      : undefined;
  const stale = Boolean(error && s);
  const actions = (
    <ActionPanel>
      <Action
        title="Show Battery"
        icon={Icon.Battery}
        onAction={() => launchCommand({ name: "battery", type: LaunchType.UserInitiated })}
      />
      <Action title="Open Battery in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("battery")} />
    </ActionPanel>
  );
  const charge = b?.percent;
  const chargeColor =
    charge === undefined
      ? tint("battery")
      : charge <= 10
        ? Color.Red
        : charge <= 20 && !b?.plugged_in
          ? Color.Orange
          : tint("battery");
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {empty && <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />}
      {charge !== undefined && (
        <Widget.Stats.Item
          id="charge"
          title="Charge"
          value={`${Math.round(charge)}%`}
          fraction={charge / 100}
          color={chargeColor}
          isStale={stale}
          actions={actions}
        />
      )}
      {b && (
        <Widget.Stats.Item
          id="time"
          title={b.charging ? "Charging" : b.plugged_in ? "Plugged in" : "Left"}
          value={
            b.charging || b.plugged_in
              ? b.minutes_remaining
                ? formatHours(b.minutes_remaining / 60)
                : "–"
              : b.minutes_remaining !== undefined
                ? formatHours(b.minutes_remaining / 60)
                : "–"
          }
          isStale={stale}
          tooltip={b.charging && b.minutes_remaining ? "until full" : undefined}
          actions={actions}
        />
      )}
      {b?.health_percent !== undefined && (
        <Widget.Stats.Item
          id="health"
          title="Health"
          value={`${Math.round(b.health_percent)}%`}
          fraction={b.health_percent / 100}
          color={b.health_percent < 80 ? Color.Orange : tint("battery")}
          isStale={stale}
          tooltip={b.cycles !== undefined ? `${b.cycles} charge cycles` : undefined}
          actions={actions}
        />
      )}
      {s?.power_watts !== undefined && (
        <Widget.Stats.Item
          id="power"
          title="Drawing"
          value={formatWatts(s.power_watts)}
          isStale={stale}
          actions={actions}
        />
      )}
    </Widget.Stats>
  );
}
