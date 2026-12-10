import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useState } from "react";
import manifest from "../../package.json";
import type { UsageWindow } from "../codex.ts";
import { useUsage } from "../use-usage.ts";
import {
  creditBalance,
  creditNumber,
  dialPercent,
  percent,
  quotaStatus,
  resetCountdown,
  setupUrl,
  tokenNumber,
  usageUrl,
  weeklyMinutes,
  windowTitle,
} from "../usage-display.ts";

const refreshIntervalMs = 5 * 60_000;
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const defaultPalette = ["#6697ff", "#61d4f5"] as const;
const accentPalettes = new Map<string, readonly [string, string]>([
  ["blue", defaultPalette],
  ["purple", ["#ac83ff", "#f2a5d9"]],
  ["green", ["#47c88b", "#9edd6c"]],
  ["pink", ["#e87eb5", "#b992f7"]],
  ["orange", ["#f39960", "#f3ca67"]],
  ["yellow", ["#e7c84c", "#b9d66d"]],
]);

async function openDashboard() {
  try {
    await launchCommand({ name: "overview", type: LaunchType.UserInitiated });
  } catch (error) {
    // Raycast 2.16 can miss a local widget's own command. Its command deeplink still resolves.
    if (!(error instanceof Error) || !error.message.includes("Command not found")) throw error;
    await open(`raycast://extensions/${manifest.author}/${manifest.name}/overview`);
  }
}

export default function CodexUsage() {
  const { indicatorStyle, accentColor } = getPreferenceValues<Preferences.Widgets.Usage>();
  const { data, loading, refresh } = useUsage();
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const refreshTimer = setInterval(refresh, refreshIntervalMs);
    const clockTimer = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  }, [refresh]);

  const windows = data?.windows ?? [];
  const primary = windows.find((window) => window.duration === weeklyMinutes) ?? windows[0];
  const secondary = windows.find((window) => window !== primary);
  const resetWindow = primary?.resetsAt ? primary : secondary?.resetsAt ? secondary : undefined;
  const countdown = resetWindow && resetCountdown(resetWindow, now);
  const resetTitle = resetWindow?.duration === weeklyMinutes ? "Week reset" : "Reset in";
  const resetTooltip = resetWindow?.resetsAt
    ? `Scheduled reset · ${time.format(resetWindow.resetsAt * 1000)}`
    : undefined;
  const { balance, monthlySpend } = data?.credits ?? {};
  const { total, recordedAt } = data?.session ?? {};
  const recorded = recordedAt ? `Recorded ${time.format(recordedAt)}` : undefined;
  const status = loading ? { title: "Loading Codex Usage", subtitle: "Fetching account usage." } : quotaStatus(data);
  const showRings = indicatorStyle !== "numbers";
  const [quotaColor, resetColor] = accentPalettes.get(accentColor ?? "") ?? defaultPalette;

  const actions = (
    <ActionPanel>
      <Action title="Open Codex Dashboard" icon={Icon.List} onAction={openDashboard} />
      {data?.status === "missing-codex" ? (
        <Action.OpenInBrowser title="Get Codex" url={setupUrl} />
      ) : (
        <Action.OpenInBrowser title="Open ChatGPT Usage" url={usageUrl} />
      )}
      <Action title="Refresh Usage" icon={Icon.ArrowClockwise} onAction={refresh} />
      <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  const quotaTooltip = (window: UsageWindow) =>
    window.resetsAt ? `Resets ${time.format(window.resetsAt * 1000)}` : "ChatGPT plan allowance remaining";

  if (indicatorStyle === "dials") {
    const renderDial = (window: UsageWindow) => {
      const title = windowTitle(window);
      return (
        <Widget.Gauges.Item
          key={window.id}
          title={title.length <= 11 ? title : "Plan left"}
          value={dialPercent(window.remaining / 100)}
          fraction={window.remaining / 100}
          color={window.remaining < 20 ? Color.Orange : quotaColor}
          tooltip={`${percent.format(window.remaining / 100)} left · ${quotaTooltip(window)}`}
        />
      );
    };
    const empty =
      data?.rateStatus === "ready" || total !== undefined
        ? { title: "No Gauge Data", subtitle: "Open the dashboard for available readings." }
        : status;
    return (
      <Widget.Gauges isLoading={loading} variant={Widget.Gauges.Variant.Dial} actions={actions}>
        <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
        {primary && renderDial(primary)}
        {countdown && (
          <Widget.Gauges.Item
            title={resetTitle}
            value={countdown.short}
            fraction={countdown.fraction}
            color={resetColor}
            tooltip={`${countdown.label} · ${resetTooltip}`}
          />
        )}
        {secondary && renderDial(secondary)}
      </Widget.Gauges>
    );
  }

  const renderWindow = (window: UsageWindow) => (
    <Widget.Stats.Item
      key={window.id}
      title={windowTitle(window)}
      value={percent.format(window.remaining / 100)}
      fraction={showRings ? window.remaining / 100 : undefined}
      color={showRings ? (window.remaining < 20 ? Color.Orange : quotaColor) : undefined}
      tooltip={quotaTooltip(window)}
    />
  );

  return (
    <Widget.Stats isLoading={loading} actions={actions}>
      <Widget.EmptyState title={status.title} subtitle={status.subtitle} />
      {primary && renderWindow(primary)}
      {countdown && (
        <Widget.Stats.Item
          title={resetTitle}
          value={countdown.label}
          fraction={showRings ? countdown.fraction : undefined}
          color={showRings ? resetColor : undefined}
          tooltip={resetTooltip}
        />
      )}
      {balance !== undefined && (
        <Widget.Stats.Item
          title="Credits left"
          value={
            typeof balance === "number" && Math.abs(balance) >= 1_000 ? compact.format(balance) : creditBalance(balance)
          }
          tooltip={`ChatGPT credit balance · ${creditBalance(balance)}`}
        />
      )}
      {balance === undefined && monthlySpend && (
        <Widget.Stats.Item
          title="Credits used"
          value={compact.format(monthlySpend.used)}
          tooltip={`${creditNumber.format(monthlySpend.used)} credits used this month`}
        />
      )}
      {secondary && renderWindow(secondary)}
      {total !== undefined && (
        <Widget.Stats.Item
          title="Session tokens"
          value={compact.format(total)}
          tooltip={[`${tokenNumber.format(total)} cumulative tokens reported by Codex`, recorded]
            .filter(Boolean)
            .join(" · ")}
        />
      )}
    </Widget.Stats>
  );
}
