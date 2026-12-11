import { isAbsolute, join } from "node:path";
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
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import manifest from "../../package.json";
import { readWidgetUsageSnapshot } from "../utils/app-server";
import { formatCompactTokens } from "../utils/format";
import {
  creditBalance,
  creditNumber,
  dialPercent,
  percent,
  quotaWindows,
  readCredits,
  readSessionUsage,
  resetCountdown,
  tokenNumber,
  weeklyMinutes,
  windowTitle,
  type SessionUsage,
  type UsageWindow,
} from "../utils/usage-metrics";

const refreshIntervalMs = 5 * 60_000;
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

async function readWidgetUsage(signal?: AbortSignal) {
  const snapshot = await readWidgetUsageSnapshot(signal);
  const blocked = snapshot.rateLimits?.ordinaryUsageAllowed === false;
  const windows = blocked ? [] : quotaWindows(snapshot.rateLimits);
  const credits = readCredits(snapshot.rateLimits);
  let session: SessionUsage | undefined;

  if (
    typeof snapshot.codexHome === "string" &&
    isAbsolute(snapshot.codexHome)
  ) {
    const sessionsDirectory = join(snapshot.codexHome, "sessions");
    for (const thread of snapshot.threads.slice(0, 6)) {
      signal?.throwIfAborted();
      if (!thread?.path || thread.parentThreadId || thread.ephemeral) continue;
      session = await readSessionUsage(thread.path, sessionsDirectory).catch(
        () => undefined,
      );
      if (session) break;
    }
  }

  return { windows, credits, session, blocked };
}

async function openCodexCommand(name: "usage-stats" | "search-threads") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    // Raycast 2.16 can miss a local widget's own command. Its command deeplink still resolves.
    if (
      !(error instanceof Error) ||
      !error.message.includes("Command not found")
    )
      throw error;
    await open(
      `raycast://extensions/${manifest.author}/${manifest.name}/${name}`,
    );
  }
}

export default function CodexUsage() {
  const { indicatorStyle, accentColor } =
    getPreferenceValues<Preferences.Widgets.Usage>();
  const abortable = useRef<AbortController>(null);
  const {
    data,
    isLoading: loading,
    revalidate: refresh,
  } = usePromise(() => readWidgetUsage(abortable.current?.signal), [], {
    abortable,
    onError: () => undefined,
  });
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
  const primary =
    windows.find((window) => window.duration === weeklyMinutes) ?? windows[0];
  const secondary = windows.find((window) => window !== primary);
  const resetWindow = primary?.resetsAt
    ? primary
    : secondary?.resetsAt
      ? secondary
      : undefined;
  const countdown = resetWindow && resetCountdown(resetWindow, now);
  const resetTitle =
    resetWindow?.duration === weeklyMinutes ? "Week reset" : "Reset in";
  const resetTooltip = resetWindow?.resetsAt
    ? `Scheduled reset · ${time.format(resetWindow.resetsAt * 1000)}`
    : undefined;
  const { balance, monthlySpend } = data?.credits ?? {};
  const { total, recordedAt } = data?.session ?? {};
  const recorded = recordedAt
    ? `Recorded ${time.format(recordedAt)}`
    : undefined;
  const credit =
    balance !== undefined
      ? {
          title: "Credits left",
          value:
            typeof balance === "number" && Math.abs(balance) >= 1_000
              ? formatCompactTokens(balance)
              : creditBalance(balance),
          tooltip: `ChatGPT credit balance · ${creditBalance(balance)}`,
        }
      : monthlySpend && {
          title: "Credits used",
          value: formatCompactTokens(monthlySpend.used),
          tooltip: `${creditNumber.format(monthlySpend.used)} credits used this month`,
        };
  const session =
    total !== undefined
      ? {
          title: "Session tokens",
          value: formatCompactTokens(total),
          tooltip: [
            `${tokenNumber.format(total)} cumulative tokens reported by Codex`,
            recorded,
          ]
            .filter(Boolean)
            .join(" · "),
        }
      : undefined;
  const status = loading
    ? { title: "Loading Codex Usage", subtitle: "Fetching account usage." }
    : data?.blocked
      ? {
          title: "Included Usage Blocked",
          subtitle: "Open Usage Stats for account details.",
        }
      : {
          title: "Usage Unavailable",
          subtitle: "Open Usage Stats to check your Codex setup.",
        };
  const showRings = indicatorStyle !== "numbers";
  const [quotaColor, resetColor] =
    accentPalettes.get(accentColor ?? "") ?? defaultPalette;

  const actions = (
    <ActionPanel>
      <Action
        title="Open Usage Stats"
        icon={Icon.BarChart}
        onAction={() => openCodexCommand("usage-stats")}
      />
      <Action
        title="Search Threads"
        icon={Icon.MagnifyingGlass}
        onAction={() => openCodexCommand("search-threads")}
      />
      <Action
        title="Refresh Usage"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
      />
    </ActionPanel>
  );

  const quotaTooltip = (window: UsageWindow) =>
    window.resetsAt
      ? `Resets ${time.format(window.resetsAt * 1000)}`
      : "ChatGPT plan allowance remaining";

  if (indicatorStyle === "dials") {
    const primaryTitle = primary && windowTitle(primary);
    const dialStatus =
      !loading && !data?.blocked && !primary && (credit || session)
        ? {
            title: "No Plan Limit Data",
            subtitle:
              "Open Usage Stats for credits or switch indicator styles.",
          }
        : status;
    return (
      <Widget.Gauges
        isLoading={loading}
        variant={Widget.Gauges.Variant.Dial}
        actions={actions}
      >
        <Widget.EmptyState
          title={dialStatus.title}
          subtitle={dialStatus.subtitle}
        />
        {primary && primaryTitle && (
          <Widget.Gauges.Item
            title={primaryTitle.length <= 11 ? primaryTitle : "Plan left"}
            value={dialPercent(primary.remaining / 100)}
            fraction={primary.remaining / 100}
            color={primary.remaining < 20 ? Color.Orange : quotaColor}
            tooltip={`${percent.format(primary.remaining / 100)} left · ${quotaTooltip(primary)}`}
          />
        )}
        {countdown && (
          <Widget.Gauges.Item
            title={resetTitle}
            value={countdown.short}
            fraction={countdown.fraction}
            color={resetColor}
            tooltip={`${countdown.label} · ${resetTooltip}`}
          />
        )}
      </Widget.Gauges>
    );
  }

  const renderWindow = (window: UsageWindow) => (
    <Widget.Stats.Item
      key={window.id}
      title={windowTitle(window)}
      value={percent.format(window.remaining / 100)}
      fraction={showRings ? window.remaining / 100 : undefined}
      color={
        showRings
          ? window.remaining < 20
            ? Color.Orange
            : quotaColor
          : undefined
      }
      tooltip={quotaTooltip(window)}
    />
  );

  return (
    <Widget.Stats isLoading={loading} actions={actions}>
      <Widget.EmptyState title={status.title} subtitle={status.subtitle} />
      {data?.blocked && (credit || session) && (
        <Widget.Stats.Item
          title="Included usage"
          value="Blocked"
          tooltip="Open Usage Stats for account details."
        />
      )}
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
      {credit && <Widget.Stats.Item {...credit} />}
      {secondary && renderWindow(secondary)}
      {session && <Widget.Stats.Item {...session} />}
    </Widget.Stats>
  );
}
