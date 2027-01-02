import { useEffect, useState } from "react";
import {
  getPreferenceValues,
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { useClocks, desktopAction } from "./shared";
import { active, creditFor, providers, visibleKeys, shouldQuery, names } from "./model.mts";
import { describe, label, mark, meterLabel, ring } from "./presentation";

export default function ResetTimes() {
  // Only this foreground command shows a live second-level clock.
  const state = useClocks(getPreferenceValues<Preferences.ResetTimes>());
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const clock = { ...state, now: Math.max(time, state.now) };
  const { now, data, p, zone, manualRefresh, loading } = clock;
  const actions = (
    <ActionPanel>
      <Action
        title="Refresh Usage"
        icon={Icon.ArrowClockwise}
        onAction={manualRefresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      <Action title="Configure Subscriptions and Time" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action
        title={clock.ends ? "Show Time Left" : "Show End Times"}
        icon={Icon.Calendar}
        onAction={clock.switchMode}
      />
      {desktopAction()}
    </ActionPanel>
  );
  const credits = providers.map((k) => creditFor(k, p, data[k], now)).filter((c) => c.status !== "hidden");
  return (
    <List searchBarPlaceholder="Filter subscriptions or limits" isLoading={loading}>
      <List.EmptyView
        title="No visible subscriptions"
        description="Enable a provider and one or more limits."
        actions={actions}
      />
      {providers
        .filter((k) => shouldQuery(p, k))
        .map((k) => {
          const source = data[k];
          const items = active(p, data, k, now);
          const note =
            source?.issue ??
            (source?.snapshot ? "Checked " + zone.stamp(source.snapshot.at) + " " + zone.label(now) : "Checking");
          return (
            <List.Section key={k} title={names[k]} subtitle={note}>
              {items.map((item) => {
                const t = meterLabel(item, clock);
                return (
                  <List.Item
                    key={item.key}
                    title={item.name}
                    icon={ring(item)}
                    keywords={[names[k], k]}
                    subtitle={item.used + "% used"}
                    accessories={[
                      { text: item.stale ? "Last " + zone.stamp(item.at) : "Resets " + zone.stamp(item.end) },
                      {
                        text: {
                          value: t.time,
                          color: item.stale ? Color.SecondaryText : k === "claude" ? Color.Orange : Color.Green,
                        },
                        tooltip: t.tooltip,
                      },
                    ]}
                    actions={actions}
                  />
                );
              })}
              {!items.length && visibleKeys(p, k).length > 0 && (
                <List.Item
                  title={label(k)}
                  icon={mark(k)}
                  subtitle={source?.issue ?? "No enabled window currently reported"}
                  actions={actions}
                />
              )}
            </List.Section>
          );
        })}
      {!!credits.length && (
        <List.Section title="Full resets" subtitle={zone.label(now)}>
          {credits.map((item) => {
            const d = describe(item, clock, true);
            const saved = item.provider === "claude";
            return (
              <List.Item
                key={item.provider}
                title={label(item.provider)}
                icon={mark(item.provider)}
                subtitle={
                  saved
                    ? "Saved deadline"
                    : item.count && item.count > 1
                      ? item.count + " available · earliest expiry"
                      : undefined
                }
                accessories={[{ text: d.text, tooltip: d.hint }]}
                actions={actions}
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
