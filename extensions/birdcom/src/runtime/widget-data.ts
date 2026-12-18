import { accessKey } from "./auth";
import { route, type Channel } from "./catalog";
import { BirdError, request } from "./client";
import { authorizeBird, SignInRequiredError } from "./oauth";
import { channelMetrics, channelTrends, metricWindow, type MetricPeriod, type MetricDisplay } from "./metrics";

export class WidgetAccessError extends Error {
  constructor(
    public title: string,
    message: string,
    public action: "key" | "connect",
  ) {
    super(message);
  }
}

export async function loadWidgetMetrics(channel: Channel, period: MetricPeriod, display: MetricDisplay = "totals") {
  // One budget covers OAuth refresh, the reads and an explicit 401 retry.
  // Raycast ends widget runs after 30 seconds; finish with an error before then.
  const signal = AbortSignal.timeout(25_000);
  let key: string | undefined;
  try {
    key = accessKey();
  } catch (error) {
    throw new WidgetAccessError(
      "Check Bird access key",
      error instanceof Error ? error.message : "Update the key in extension preferences.",
      "key",
    );
  }
  const credential = (rejected?: string) => key ?? authorizeBird(rejected, false, { interactive: false, signal });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = new Date();
  const window = metricWindow(period, now, timezone);
  const grain = period === "1" ? "hour" : "day";
  // Include the next midnight before filtering future buckets. On half-hour DST
  // days, flooring 23:59 can otherwise omit the final elapsed-hour bucket.
  const nextMidnight = new Date(`${window.to}T00:00:00`);
  nextMidnight.setDate(nextMidnight.getDate() + 1);
  const seriesWindow =
    period === "1"
      ? {
          from: new Date(`${window.from}T00:00:00`).toISOString(),
          to: nextMidnight.toISOString(),
          timezone,
        }
      : window;
  const readResource = async (token: string, name: string, query = {}) => {
    try {
      return await request(token, route(name), { query, signal });
    } catch (error) {
      if (error instanceof BirdError && error.code === "E02035")
        throw new WidgetAccessError(
          name === "workspace.get" ? "Workspace access needed" : "Channel access needed",
          `Grant ${route(name).scopes.join(", ")} to ${key ? "the saved access key" : "your Bird connection"}.`,
          key ? "key" : "connect",
        );
      if (error instanceof BirdError && error.authenticationRefused && key)
        throw new WidgetAccessError(
          "Replace Bird access key",
          "Update or clear the saved key in extension preferences.",
          "key",
        );
      throw error;
    }
  };
  const read = async (token: string) => {
    // Both responses must belong to the same credential, including after refresh.
    const [workspace, summary, series] = await Promise.all([
      readResource(token, "workspace.get"),
      readResource(token, `${channel}.stats.summary`, window),
      display === "trends"
        ? readResource(token, `${channel}.stats.${grain === "hour" ? "hourly" : "daily"}`, seriesWindow)
        : undefined,
    ]);
    if (typeof workspace.id !== "string" || typeof workspace.name !== "string")
      throw new Error("Bird returned an incomplete workspace. Try refreshing.");
    const freshness = [summary, ...(series ? [series] : [])].map((response) => {
      const periodData = response.period as { data_as_of?: unknown } | undefined;
      return typeof periodData?.data_as_of === "string" ? Date.parse(periodData.data_as_of) : NaN;
    });
    return {
      workspace: { id: workspace.id, name: workspace.name },
      window,
      asOf: freshness.every(Number.isFinite) ? new Date(Math.min(...freshness)) : undefined,
      metrics: channelMetrics(channel, summary),
      trends: series ? channelTrends(channel, series, grain, now.getTime()) : undefined,
      grain,
    };
  };
  const token = await credential();
  try {
    return await read(token);
  } catch (error) {
    if (!(error instanceof BirdError) || !error.authenticationRefused || key) throw error;
    try {
      return await read(await credential(token));
    } catch (retryError) {
      if (retryError instanceof BirdError && retryError.authenticationRefused) throw new SignInRequiredError();
      throw retryError;
    }
  }
}
