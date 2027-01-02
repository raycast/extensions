import { Action, ActionPanel, Detail, Icon, Toast, showToast, Keyboard } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { asMcpError, titleFor } from "./command";
import { IkunaMcpClient, type IkunaList, type ProductivityTrendsResponse, type TodayActivityData } from "./mcp";
import { controlResultPresentation } from "./helper";
import {
  averageSwitchesExcludingToday,
  formatDuration,
  generateVerdict,
  getPast7Days,
  sevenDayWindow,
  type DayPoint,
} from "./today-window";

interface LoadedData {
  deepWorkSeconds: number;
  bestDeepWorkSeconds: number;
  switchesToday: number;
  avgSwitches: number;
  activeSeconds: number;
  focusScore?: number | null;
  activeSpaceName?: string;
  lastFocusActiveSeconds: number | null;
  lastFocusRecordedAt: number | null;
  historyCount: number;
  sevenDays: DayPoint[];
  weeklyTrendSummary?: string;
}

const SPARK_BARS = [" ", " ", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

export default function IkunaToday() {
  const [data, setData] = useState<LoadedData>();
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<Error>();
  const [recordedText, setRecordedText] = useState<string>();
  const clientRef = useRef<IkunaMcpClient | null>(null);

  const recordedAt = data?.lastFocusRecordedAt;
  useEffect(() => {
    if (recordedAt == null) {
      setRecordedText(undefined);
      return;
    }
    // Keep the relative label current without rendering for every clock tick.
    const update = () => {
      const seconds = Math.max(0, Math.floor((Date.now() - recordedAt) / 1000));
      setRecordedText(seconds < 60 ? "just now" : `${formatDuration(seconds)} ago`);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [recordedAt]);

  const loadData = useCallback(async () => {
    setError(undefined);
    setLoading(true);

    if (clientRef.current) {
      const prev = clientRef.current;
      clientRef.current = null;
      void prev.close();
    }

    const client = new IkunaMcpClient();
    clientRef.current = client;

    try {
      const now = new Date();
      const { startDate, endDate } = sevenDayWindow(now);

      const [summaryRes, rangeRes, trendsRes, ikunasRes] = await Promise.allSettled([
        client.activitySummary(endDate),
        client.activityRange(startDate, endDate),
        client.productivityTrends("week"),
        client.listIkunas(),
      ]);

      if (clientRef.current !== client) return;

      if (summaryRes.status === "rejected") {
        throw summaryRes.reason;
      }

      const summary = summaryRes.value.summary ?? {
        localDate: endDate,
        activeSeconds: 0,
        deepWorkSeconds: 0,
        contextSwitchCount: 0,
      };

      // Unpack range days (supporting both { range: { days: [] } } and { days: [] })
      const rangeDays: TodayActivityData[] =
        rangeRes.status === "fulfilled" ? (rangeRes.value.range?.days ?? rangeRes.value.days ?? []) : [];

      const ikunaList: IkunaList = ikunasRes.status === "fulfilled" ? ikunasRes.value : { ikunas: [] };

      const trends: ProductivityTrendsResponse = trendsRes.status === "fulfilled" ? trendsRes.value : {};

      // Calculate personal best deep work across 7-day rolling history
      let bestDeepWork = summary.deepWorkSeconds;
      for (const day of rangeDays) {
        if (day.deepWorkSeconds > bestDeepWork) {
          bestDeepWork = day.deepWorkSeconds;
        }
      }

      const sevenDays = getPast7Days(rangeDays, summary, now);
      const { avgSwitches, baselineCount } = averageSwitchesExcludingToday(sevenDays);

      // Latest deep-work block. The activity payload carries block start/end
      // only, and a block's end is either its true end or the time the summary
      // was produced (ongoing blocks are clamped to it), so this view reports
      // when the data was recorded, never that a session ended or is running.
      let lastFocusActiveSeconds: number | null = null;
      let lastFocusRecordedAt: number | null = null;
      const latestFocus = summary.focusBlocks?.[summary.focusBlocks.length - 1];

      if (latestFocus && latestFocus.activeSeconds > 0) {
        lastFocusActiveSeconds = latestFocus.activeSeconds;
        lastFocusRecordedAt = new Date(latestFocus.endedAt).getTime();
      }

      // Weekly trend summary
      let weeklyTrendSummary: string | undefined = undefined;
      const focusMetric = trends.metrics?.find((m) => m.metric.includes("focus_score") || m.metric.includes("focus"));
      if (focusMetric && focusMetric.changePercentage !== undefined && focusMetric.changePercentage !== 0) {
        const sign = focusMetric.changePercentage > 0 ? "+" : "";
        weeklyTrendSummary = `${sign}${Math.round(focusMetric.changePercentage)}% vs last week`;
      }

      setData({
        deepWorkSeconds: summary.deepWorkSeconds,
        bestDeepWorkSeconds: bestDeepWork,
        switchesToday: summary.contextSwitchCount,
        avgSwitches,
        activeSeconds: summary.activeSeconds,
        focusScore: summary.focusScore,
        activeSpaceName: ikunaList.activeIkuna?.name,
        lastFocusActiveSeconds,
        lastFocusRecordedAt,
        historyCount: baselineCount,
        sevenDays,
        weeklyTrendSummary,
      });
    } catch (err) {
      if (clientRef.current === client) {
        setError(asMcpError(err));
      }
    } finally {
      if (clientRef.current === client) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadData();
    return () => {
      if (clientRef.current) {
        const client = clientRef.current;
        clientRef.current = null;
        void client.close();
      }
    };
  }, [loadData]);

  async function handleOpenDashboard() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Opening Ikuna Dashboard…" });
    const client = new IkunaMcpClient();
    try {
      const result = await client.control("dashboard");
      const presentation = controlResultPresentation(result, "Opened Dashboard.");
      toast.style = presentation.failure ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = presentation.title;
      toast.message = presentation.message;
    } catch (err) {
      const mcpError = asMcpError(err);
      toast.style = Toast.Style.Failure;
      toast.title = titleFor(mcpError);
      toast.message = mcpError.message;
    } finally {
      await client.close();
    }
  }

  if (error) {
    const mcpError = asMcpError(error);
    return (
      <Detail
        markdown={`> ⚠️ **${titleFor(mcpError)}**\n>\n> ${mcpError.message}`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void loadData()} />
            <Action.Open title="Open Ikuna" target="ikuna://" />
          </ActionPanel>
        }
      />
    );
  }

  // Compute live state line with ticking duration
  let currentState = "Idle";
  let currentStateIcon = Icon.Circle;
  if (data?.activeSpaceName) {
    currentState = `Active: ${data.activeSpaceName}`;
    currentStateIcon = Icon.CheckCircle;
  }

  // "Recorded" wording: the payload's block end is either the true end or the
  // snapshot time, so we say when the figure was recorded, not that it ended.
  let lastFocusText: string | undefined;
  if (data?.lastFocusActiveSeconds != null && recordedText) {
    lastFocusText = `${formatDuration(data.lastFocusActiveSeconds)}, recorded ${recordedText}`;
  }

  const deepWorkSeconds = data?.deepWorkSeconds ?? 0;
  const bestDeepWorkSeconds = data?.bestDeepWorkSeconds ?? 0;
  const deepWorkStr = formatDuration(deepWorkSeconds);
  const bestDeepWorkStr = formatDuration(bestDeepWorkSeconds);
  const activeTimeStr = formatDuration(data?.activeSeconds ?? 0);
  const switchesToday = data?.switchesToday ?? 0;
  const avgSwitches = data?.avgSwitches ?? 0;
  const hasHistory = (data?.historyCount ?? 0) > 0;
  const focusScore = data?.focusScore;

  // Verdict line
  const verdict = generateVerdict(switchesToday, avgSwitches, deepWorkSeconds, bestDeepWorkSeconds, hasHistory);

  // Deep work display string
  let deepWorkDisplayText = deepWorkStr;
  if (bestDeepWorkSeconds === 0) {
    deepWorkDisplayText = deepWorkSeconds > 0 ? `${deepWorkStr} (First session)` : "0m (No deep work yet)";
  } else if (!hasHistory) {
    deepWorkDisplayText = `${deepWorkStr} (First recorded day)`;
  } else if (deepWorkSeconds >= bestDeepWorkSeconds && deepWorkSeconds > 0) {
    deepWorkDisplayText = `${deepWorkStr} (Best in 7 days)`;
  } else {
    deepWorkDisplayText = `${deepWorkStr} (Best: ${bestDeepWorkStr})`;
  }

  // Generate 7-Day Activity & Trend Line Chart
  const sevenDays = data?.sevenDays ?? [];
  const trendCharts = renderActivityTrends(
    sevenDays,
    hasHistory,
    data?.activeSeconds ?? 0,
    deepWorkSeconds,
    switchesToday,
  );

  const scoreText =
    focusScore !== undefined && focusScore !== null ? `${Math.round(focusScore)} / 100` : "No score yet";
  const bestRef = bestDeepWorkSeconds > 0 ? `Best: ${bestDeepWorkStr}` : "No best day yet";
  const avgRef = hasHistory && avgSwitches > 0 ? `Avg: ${avgSwitches}` : "No average yet";

  const markdown = `
# ⚡️ Ikuna Today

> 💡 **${verdict}**

| Metric | Today | Reference |
|:---|:---|:---|
| 📊 **Focus Score** | **${scoreText}** | Daily quality |
| 🎯 **Deep Work** | **${deepWorkStr}** | ${bestRef} |
| 🔀 **Context Switches** | **${switchesToday}** | ${avgRef} |
| ⏱ **Active Time** | **${activeTimeStr}** | Total recorded |

### 7-Day Rolling Trend
${trendCharts}
`.trim();

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Focus Score" text={scoreText} icon={Icon.Gauge} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Deep Work Today" text={deepWorkDisplayText} icon={Icon.BullsEye} />
          <Detail.Metadata.Label
            title="Best Deep Work Day"
            text={bestDeepWorkSeconds > 0 ? bestDeepWorkStr : "No data yet"}
            icon={Icon.Trophy}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Context Switches" text={`${switchesToday}`} icon={Icon.Shuffle} />
          <Detail.Metadata.Label
            title="7-Day Avg Switches"
            text={hasHistory && avgSwitches > 0 ? `${avgSwitches} / day` : "Not enough history yet"}
            icon={Icon.LineChart}
          />
          {data?.weeklyTrendSummary && (
            <Detail.Metadata.Label title="Weekly Trend" text={data.weeklyTrendSummary} icon={Icon.LineChart} />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Active Time Today" text={activeTimeStr} icon={Icon.Clock} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Current State" text={currentState} icon={currentStateIcon} />
          {lastFocusText && <Detail.Metadata.Label title="Last Deep Work" text={lastFocusText} icon={Icon.BullsEye} />}
          {data?.activeSpaceName && (
            <Detail.Metadata.Label title="Active Ikuna" text={data.activeSpaceName} icon={Icon.AppWindow} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Open Dashboard" icon={Icon.AppWindowGrid3x3} onAction={() => void handleOpenDashboard()} />
          <Action
            title="Reload"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => void loadData()}
          />
        </ActionPanel>
      }
    />
  );
}

function renderActivityTrends(
  days: DayPoint[],
  hasHistory: boolean,
  activeSeconds: number,
  deepWorkSeconds: number,
  switchesToday: number,
): string {
  if (!days || days.length === 0) {
    return `\`\`\`
Day      Active   Deep Work   Switches   Status
Today    ${formatDuration(activeSeconds).padEnd(8)} ${formatDuration(deepWorkSeconds).padEnd(10)} ${`${switchesToday}`.padEnd(10)} Tracking Live
\`\`\`
*Rolling 7-day history will accumulate as daily activity logs are recorded.*`;
  }

  const recordedDays = days.filter((d) => d.hasData);

  if (!hasHistory || recordedDays.length <= 1) {
    const today = days[days.length - 1];
    const todayActive = today?.activeSeconds ?? activeSeconds;
    const todayDeep = today?.deepWorkSeconds ?? deepWorkSeconds;
    const todaySwitches = today?.switches ?? switchesToday;

    return `\`\`\`
Day      Active   Deep Work   Switches   Status
Today    ${formatDuration(todayActive).padEnd(8)} ${formatDuration(todayDeep).padEnd(10)} ${`${todaySwitches}`.padEnd(10)} Tracking Live
\`\`\`
*Rolling 7-day history will accumulate as daily activity logs are recorded.*`;
  }

  // Line graph sparklines
  const maxActive = Math.max(...days.map((d) => d.activeSeconds), 1);
  const maxSwitches = Math.max(...days.map((d) => d.switches), 1);
  const maxDeep = Math.max(...days.map((d) => d.deepWorkSeconds), 1);

  const activeSpark = days.map((d) => sparkChar(d.activeSeconds, maxActive)).join(" ");
  const switchSpark = days.map((d) => sparkChar(d.switches, maxSwitches)).join(" ");
  const deepSpark = days.map((d) => sparkChar(d.deepWorkSeconds, maxDeep)).join(" ");

  const colWidth = 7;
  const headerRow = days.map((d) => d.label.padEnd(colWidth)).join("");
  const activeRow = days
    .map((d) => (d.activeSeconds > 0 ? formatCompact(d.activeSeconds) : "-").padEnd(colWidth))
    .join("");
  const switchRow = days.map((d) => (d.switches > 0 ? `${d.switches}` : "-").padEnd(colWidth)).join("");

  const todayPoint = days[days.length - 1];
  return `\`\`\`
Active:    ${activeSpark}  (${formatDuration(todayPoint?.activeSeconds ?? activeSeconds)} today)
Switches:  ${switchSpark}  (${todayPoint?.switches ?? switchesToday} today)
Deep Work: ${deepSpark}  (${formatDuration(todayPoint?.deepWorkSeconds ?? deepWorkSeconds)} today)

${headerRow}
${activeRow}
${switchRow} (switches)
\`\`\``;
}

function sparkChar(val: number, max: number): string {
  if (val <= 0) return " ";
  const idx = Math.min(SPARK_BARS.length - 1, Math.max(1, Math.round((val / max) * (SPARK_BARS.length - 1))));
  return SPARK_BARS[idx];
}

function formatCompact(seconds: number): string {
  if (seconds < 3600) {
    return `${Math.round(seconds / 60)}m`;
  }
  return `${(seconds / 3600).toFixed(1)}h`;
}
