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
import {
  readWidgetUsageSnapshot,
  readTokenActivity,
} from "../utils/app-server";
import { formatCompactTokens } from "../utils/format";
import {
  estimateRunway,
  nextRefreshDelay,
  widgetMetrics,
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
  mergeWidgetSnapshot,
  staleReadingTime,
  type Snapshot,
  type SessionUsage,
  type UsageWindow,
} from "../utils/usage-metrics";
import { calculateRecentTokenUsage, chartReadings } from "../utils/token-usage";

const time = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const forecastTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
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

async function readWidgetUsage(
  metrics: string[],
  previous?: Snapshot,
  signal?: AbortSignal,
): Promise<Snapshot> {
  if (!metrics.length) return { fetchedAt: Date.now(), windows: [] };
  if (metrics.includes("chart")) {
    const { dailyUsageBuckets: daily } = await readTokenActivity(signal);
    return { fetchedAt: Date.now(), windows: [], daily };
  }
  const limits = metrics.some((key) =>
    ["plan", "reset", "secondary", "pace", "credits", "spend"].includes(key),
  );
  const snapshot = await readWidgetUsageSnapshot(
    {
      limits,
      session: metrics.includes("session"),
      daily: metrics.includes("today") || metrics.includes("week"),
    },
    signal,
  );
  const blocked = snapshot.rateLimits?.ordinaryUsageAllowed === false;
  const windows = blocked ? [] : quotaWindows(snapshot.rateLimits);
  const credits = readCredits(snapshot.rateLimits);
  let session: SessionUsage | undefined;
  let sessionReadFailed = false;

  if (
    typeof snapshot.codexHome === "string" &&
    isAbsolute(snapshot.codexHome)
  ) {
    const sessionsDirectory = join(snapshot.codexHome, "sessions");
    for (const thread of snapshot.threads.slice(0, 6)) {
      signal?.throwIfAborted();
      if (!thread?.path || thread.parentThreadId || thread.ephemeral) continue;
      session = await readSessionUsage(thread.path, sessionsDirectory).catch(
        () => {
          sessionReadFailed = true;
          return undefined;
        },
      );
      if (session) break;
    }
  }

  signal?.throwIfAborted();
  return mergeWidgetSnapshot(
    {
      codexHome: snapshot.codexHome,
      windows,
      credits,
      session,
      blocked,
      daily: snapshot.daily,
      fetchedAt: Date.now(),
    },
    {
      ...snapshot.failed,
      session: snapshot.failed.session || (!session && sessionReadFailed),
    },
    previous,
  );
}

const commands = [
  { name: "usage-stats", title: "Open Usage Stats", icon: Icon.BarChart },
  {
    name: "search-threads",
    title: "Search Threads",
    icon: Icon.MagnifyingGlass,
  },
  { name: "open-codex", title: "Open Codex", icon: Icon.AppWindow },
] as const;

async function openCodexCommand(name: (typeof commands)[number]["name"]) {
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

type Reading = Pick<
  Widget.Stats.Item.Props,
  "title" | "value" | "tooltip" | "fraction" | "color"
>;

function planReading(window: UsageWindow, color: string): Reading {
  return {
    title: windowTitle(window),
    value: percent.format(window.remaining / 100),
    fraction: window.remaining / 100,
    color: window.remaining < 20 ? Color.Orange : color,
    tooltip: window.resetsAt
      ? `Resets ${time.format(window.resetsAt * 1000)}`
      : "ChatGPT plan allowance remaining",
  };
}

function getReadings(
  data: Snapshot,
  now: number,
  palette: readonly [string, string],
  dailyAt: number,
) {
  const { windows, session, credits, daily } = data;
  const primary =
    windows.find((window) => window.duration === weeklyMinutes) ?? windows[0];
  const secondary = windows.find((window) => window !== primary);
  const items = new Map<string, Reading>();
  if (primary) {
    items.set("plan", planReading(primary, palette[0]));
    const forecast = estimateRunway(primary, data.fetchedAt);
    if (forecast && primary.resetsAt && primary.resetsAt * 1000 > now) {
      items.set("pace", {
        title:
          primary.duration === weeklyMinutes
            ? "Weekly forecast"
            : "Plan forecast",
        value: forecast.lastsUntilReset
          ? "On track"
          : forecastTime.format(forecast.exhaustedAt),
        tooltip: forecast.lastsUntilReset
          ? "At your average pace, the allowance should last until reset."
          : `At your average pace, usage may run out ${time.format(forecast.exhaustedAt)}.`,
      });
    }
  }
  if (secondary) items.set("secondary", planReading(secondary, palette[1]));
  const reset = primary?.resetsAt ? primary : secondary;
  const countdown = reset && resetCountdown(reset, now);
  if (reset?.resetsAt && countdown)
    items.set("reset", {
      title: reset.duration === weeklyMinutes ? "Week reset" : "Reset in",
      value: countdown.label,
      fraction: countdown.fraction,
      color: palette[1],
      tooltip: `Scheduled reset · ${time.format(reset.resetsAt * 1000)}`,
    });
  const balance = credits?.balance;
  if (balance !== undefined)
    items.set("credits", {
      title: "Credits left",
      value:
        typeof balance === "number" && Math.abs(balance) >= 1000
          ? formatCompactTokens(balance)
          : creditBalance(balance),
      tooltip: `ChatGPT credit balance · ${creditBalance(balance)}`,
    });
  if (credits?.monthlySpend) {
    const { used, limit } = credits.monthlySpend;
    const spend = {
      title: "Credits used",
      value: formatCompactTokens(used),
      tooltip: `${creditNumber.format(used)}${limit === undefined ? "" : " of " + creditNumber.format(limit)} credits used this month`,
    };
    items.set("spend", spend);
    if (balance === undefined) items.set("credits", spend);
  }
  if (session)
    items.set("session", {
      title: "Session tokens",
      value: formatCompactTokens(session.total),
      tooltip: [
        `${tokenNumber.format(session.total)} cumulative tokens reported by Codex`,
        session.recordedAt && `Recorded ${time.format(session.recordedAt)}`,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  if (daily) {
    const { todayTokens, lastSevenDaysTokens } = calculateRecentTokenUsage(
      daily,
      new Date(dailyAt),
    );
    items.set("today", {
      title: "Tokens today",
      value: formatCompactTokens(todayTokens),
      tooltip: `${tokenNumber.format(todayTokens)} tokens today`,
    });
    items.set("week", {
      title: "Last 7 days",
      value: formatCompactTokens(lastSevenDaysTokens),
      tooltip: `${tokenNumber.format(lastSevenDaysTokens)} tokens in the last seven days`,
    });
  }
  return { items, primary, countdown };
}

export default function CodexUsage() {
  const {
    indicatorStyle,
    accentColor,
    primaryAction,
    metric1,
    metric2,
    metric3,
    metric4,
  } = getPreferenceValues<Preferences.Widgets.Usage>();
  const metrics = widgetMetrics(indicatorStyle, [
    metric1,
    metric2,
    metric3,
    metric4,
  ]);
  const metricKey = metrics.join(",");
  const abortable = useRef<AbortController>(null);
  const lastSnapshot = useRef<{ key: string; snapshot: Snapshot } | undefined>(
    undefined,
  );
  const {
    data: result,
    error,
    isLoading: loading,
    revalidate: refresh,
  } = usePromise(
    (key: string) =>
      readWidgetUsage(
        key ? key.split(",") : [],
        lastSnapshot.current?.key === key
          ? lastSnapshot.current.snapshot
          : undefined,
        abortable.current?.signal,
      ),
    [metricKey],
    {
      abortable,
      onError: () => undefined,
      onData: (snapshot) => {
        lastSnapshot.current = { key: metricKey, snapshot };
      },
    },
  );
  const data =
    result ??
    (lastSnapshot.current?.key === metricKey
      ? lastSnapshot.current.snapshot
      : undefined);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(clock);
  }, []);
  useEffect(() => {
    if (loading || !metricKey) return;
    const delay =
      data && !error
        ? nextRefreshDelay(data.windows, data.fetchedAt, Date.now())
        : 300_000;
    const timer = setTimeout(() => {
      setNow(Date.now());
      void refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [loading, data, error, refresh, metricKey]);

  const palette = accentPalettes.get(accentColor ?? "") ?? defaultPalette;
  const actions = (
    <ActionPanel>
      {[...commands]
        .sort(
          (a, b) =>
            Number(b.name === primaryAction) - Number(a.name === primaryAction),
        )
        .map((command) => (
          <Action
            key={command.name}
            title={command.title}
            icon={command.icon}
            onAction={() => openCodexCommand(command.name)}
          />
        ))}
      <Action
        title="Refresh Usage"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
      />
    </ActionPanel>
  );
  const staleAt = (key: string) =>
    data && staleReadingTime(data, key, Boolean(error));
  const stale = Boolean(error && data);
  const tooltip = (
    text?: string,
    updated = stale ? data?.fetchedAt : undefined,
  ) =>
    updated !== undefined
      ? `Last updated ${time.format(updated)} · Refresh failed`
      : text;
  const empty = loading
    ? "Loading Codex Usage"
    : data?.blocked
      ? "Included Usage Blocked"
      : !metrics.length
        ? "Choose Metrics"
        : error
          ? "Couldn’t Refresh Usage"
          : "Usage Unavailable";
  if (indicatorStyle === "chart") {
    const points = chartReadings(
      data?.daily ?? [],
      new Date(staleAt("chart") ?? now),
    );
    const total = points.reduce<number>((sum, x) => sum + (x ?? 0), 0);
    return (
      <Widget.Charts isLoading={loading} actions={actions}>
        <Widget.EmptyState
          title={loading || error ? empty : "No Daily Activity"}
          subtitle="Open Usage Stats for token totals."
        />
        {points.some((p) => p !== null) && (
          <Widget.Charts.Item
            title={stale ? "Tokens · Outdated" : "Tokens · 14 days"}
            points={points}
            min={0}
            color={palette[0]}
            accessories={[
              {
                text: formatCompactTokens(total),
                tooltip: tooltip(
                  `${tokenNumber.format(total)} tokens reported in 14 days`,
                ),
              },
            ]}
          />
        )}
      </Widget.Charts>
    );
  }
  const currentTime = Math.max(now, data?.fetchedAt ?? 0);
  const { items, primary, countdown } = getReadings(
    data ?? { windows: [], fetchedAt: now },
    currentTime,
    palette,
    staleAt("today") ?? currentTime,
  );
  const plan = items.get("plan");
  const reset = items.get("reset");
  if (indicatorStyle === "dials") {
    return (
      <Widget.Gauges
        isLoading={loading}
        variant={Widget.Gauges.Variant.Dial}
        actions={actions}
      >
        <Widget.EmptyState
          title={empty}
          subtitle="Open Usage Stats for account details."
        />
        {plan && primary && (
          <Widget.Gauges.Item
            {...plan}
            title={plan.title.length <= 11 ? plan.title : "Plan left"}
            value={dialPercent(primary.remaining / 100)}
            isStale={stale}
            tooltip={tooltip(`${plan.value} left · ${plan.tooltip}`)}
          />
        )}
        {reset && countdown && (
          <Widget.Gauges.Item
            {...reset}
            value={countdown.short}
            isStale={stale}
            tooltip={tooltip(`${countdown.label} · ${reset.tooltip}`)}
          />
        )}
      </Widget.Gauges>
    );
  }

  const readings = new Map<Reading, number | null | undefined>();
  const titles = new Map([
    ["today", "Tokens today"],
    ["week", "Last 7 days"],
    ["session", "Session tokens"],
  ]);
  const unavailable = (title: string): Reading => ({
    title,
    value: "Unavailable",
    tooltip: "Refresh failed · Try Refresh Usage.",
  });
  if (data?.blocked || staleAt("plan") === null) {
    readings.set(
      data?.blocked
        ? {
            title: "Included usage",
            value: "Blocked",
            tooltip: "Open Usage Stats for account details.",
          }
        : unavailable("Included usage"),
      staleAt("plan"),
    );
  }
  for (const key of metrics) {
    const updated = staleAt(key);
    if (key === "pace" && updated !== undefined) continue;
    const item = items.get(key);
    if (item) readings.set(item, updated);
    else if (updated === null) {
      const title = titles.get(key);
      if (title) readings.set(unavailable(title), null);
    }
  }
  const rings = indicatorStyle !== "numbers";
  return (
    <Widget.Stats isLoading={loading} actions={actions}>
      <Widget.EmptyState
        title={empty}
        subtitle={
          data?.blocked || error
            ? "Open Usage Stats for account details."
            : "Choose available readings in Configure Widget."
        }
      />
      {[...readings].slice(0, 4).map(([item, updated], index) => (
        <Widget.Stats.Item
          key={index + item.title}
          {...item}
          fraction={rings ? item.fraction : undefined}
          color={rings ? item.color : undefined}
          isStale={updated !== undefined}
          tooltip={
            updated === null ? item.tooltip : tooltip(item.tooltip, updated)
          }
        />
      ))}
    </Widget.Stats>
  );
}
