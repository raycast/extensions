import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { appIcon, glyph, ring, tint } from "./lib/look";
import { BatteryAnswer } from "./lib/types";
import { formatHours, formatWatts, openVitals, showInVitals, vitals } from "./lib/vitals";

export default function BatteryCommand() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<BatteryAnswer>(["battery"]));
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const battery = data?.battery;
  const life = data?.battery_life;
  const open = (
    <ActionPanel>
      <Action title="Open Battery in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("battery")} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );
  if (data && !battery) {
    return (
      <List>
        <List.EmptyView icon={Icon.Plug} title="This Mac has no battery" />
      </List>
    );
  }
  const percent = battery?.percent ?? 0;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter battery readings and apps">
      {battery && (
        <List.Section title="Battery" subtitle={measuredText(data?.measured_seconds_ago)}>
          <List.Item
            title={`${percent}%`}
            icon={ring(percent / 100, percent <= 10 ? Color.Red : percent <= 20 ? Color.Orange : tint("battery"))}
            subtitle={
              battery.charging
                ? "Charging"
                : battery.plugged_in
                  ? "Plugged in"
                  : battery.minutes_remaining
                    ? `${formatHours(battery.minutes_remaining / 60)} left`
                    : "On battery"
            }
            accessories={[
              ...(battery.charging ? [{ icon: glyph("battery", Icon.BatteryCharging), tooltip: "Charging" }] : []),
              {
                text: data?.power_watts !== undefined ? `the Mac draws ${formatWatts(data.power_watts)}` : undefined,
              },
            ]}
            actions={open}
          />
          {battery.health_percent !== undefined && (
            <List.Item
              title="Health"
              icon={ring(battery.health_percent / 100, battery.health_percent < 80 ? Color.Orange : tint("battery"))}
              subtitle={battery.health_percent < 80 ? "below 80% of new" : undefined}
              accessories={[
                { text: { value: `${battery.health_percent}% of its design capacity`, color: Color.PrimaryText } },
              ]}
              actions={open}
            />
          )}
          {battery.cycles !== undefined && (
            <List.Item
              title="Cycle count"
              icon={{ source: Icon.Repeat, tintColor: tint("battery") }}
              accessories={[{ text: { value: `${battery.cycles}`, color: Color.PrimaryText } }]}
              actions={open}
            />
          )}
        </List.Section>
      )}
      {life && (
        <List.Section title="How long a charge lasts" subtitle="from 30 days of readings">
          {life.typical_hours_awake?.from_100_to_20_percent !== undefined && (
            <List.Item
              title="100% to 20%"
              icon={{ source: Icon.Clock, tintColor: tint("battery") }}
              accessories={[{ text: formatHours(life.typical_hours_awake.from_100_to_20_percent) }]}
              actions={open}
            />
          )}
          {life.typical_hours_awake?.from_100_to_empty !== undefined && (
            <List.Item
              title="100% to empty"
              icon={{ source: Icon.Clock, tintColor: tint("battery") }}
              accessories={[{ text: formatHours(life.typical_hours_awake.from_100_to_empty) }]}
              actions={open}
            />
          )}
          {life.drain_percent_per_awake_hour !== undefined && (
            <List.Item
              title="Drain"
              icon={{ source: Icon.ArrowDown, tintColor: tint("battery") }}
              accessories={[{ text: `${life.drain_percent_per_awake_hour.toFixed(1)}% an hour awake` }]}
              actions={open}
            />
          )}
          {life.last_charge && (
            <List.Item
              title="Last charge"
              icon={{ source: Icon.Calendar, tintColor: tint("battery") }}
              accessories={[
                {
                  text: `${life.last_charge.from_percent}% to ${life.last_charge.to_percent}% in ${formatHours(life.last_charge.hours_awake ?? life.last_charge.hours)} awake`,
                },
              ]}
              actions={open}
            />
          )}
        </List.Section>
      )}
      <List.Section title="Drawing the most power">
        {(data?.apps ?? []).map((app) => (
          <List.Item
            key={app.path ?? app.name}
            title={app.name}
            icon={appIcon(app.name, app.path, app.is_macos ? Icon.Desktop : Icon.AppWindow)}
            accessories={[{ text: { value: formatWatts(app.power_watts), color: Color.PrimaryText } }]}
            actions={
              <ActionPanel>
                <Action title="Show in Vitals" icon={Icon.AppWindow} onAction={() => showInVitals(app.name)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
