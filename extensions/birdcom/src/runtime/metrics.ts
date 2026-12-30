import type { Channel } from "./catalog";
import type { Values } from "./types";

export type MetricPeriod = "1" | "7" | "30";
export type MetricDisplay = "trends" | "totals";

export function metricWindow(period: MetricPeriod, now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  const to = `${part("year")}-${part("month")}-${part("day")}`;
  // Subtract calendar days, not local hours, across daylight-saving changes.
  const from = new Date(`${to}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - Number(period) + 1);
  return { from: from.toISOString().slice(0, 10), to, timezone };
}

export interface Metric {
  id: string;
  title: string;
  value: number | null;
  rate?: boolean;
  description: string;
}

function value(record: Values, name: string, nullable = false): number | null {
  const result = record[name];
  if (nullable && result === null) return null;
  if (typeof result !== "number" || !Number.isFinite(result) || result < 0 || (!nullable && !Number.isInteger(result)))
    throw new Error("Bird returned incomplete channel statistics. Try refreshing.");
  return result;
}

export function channelMetrics(channel: Channel, response: Values, includeRates = true): Metric[] {
  const delivery = response[channel === "amb" ? "counts" : "delivery"];
  if (!delivery || typeof delivery !== "object" || Array.isArray(delivery))
    throw new Error("Bird returned incomplete channel statistics. Try refreshing.");
  const counts = delivery as Values;
  const count = (name: string) => value(counts, name)!;
  const rate = (name: string) => {
    const result = value(counts, name, true);
    if (result !== null && result > 1) throw new Error("Bird returned an invalid channel rate. Try refreshing.");
    return result;
  };
  const metrics: Metric[] =
    channel === "amb"
      ? [
          {
            id: "sent",
            title: "Sent",
            value: count("sent"),
            description: "Messages handed off to Apple. Apple does not provide delivery receipts.",
          },
          {
            id: "sent-rate",
            title: "Sent rate",
            value: includeRates ? rate("sent_rate") : null,
            rate: true,
            description: "Share of accepted messages acknowledged by Apple.",
          },
          {
            id: "failed",
            title: "Send failures",
            value: count("send_failed"),
            description: "Accepted messages that could not be handed off to Apple. Excludes rejected messages.",
          },
          {
            id: "accepted",
            title: "Accepted",
            value: count("accepted"),
            description: "Messages accepted for sending after admission checks.",
          },
        ]
      : [
          {
            id: "delivered",
            title: channel === "email" ? "Server accepted" : "Delivered",
            value: count("delivered"),
            description:
              channel === "email"
                ? "Recipients whose message the receiving mail server accepted."
                : "Messages confirmed delivered to the recipient's device. Recent sends may still be awaiting receipts.",
          },
          {
            id: "delivery-rate",
            title: "Delivery rate",
            value: includeRates ? rate("delivery_rate") : null,
            rate: true,
            description:
              channel === "email"
                ? "Effective deliveries after bounce signals, divided by delivery attempts. Uses Bird's reported rate."
                : "Share of accepted messages confirmed delivered. Uses Bird's reported rate.",
          },
          {
            id: "failed",
            title: channel === "email" ? "Bounces" : "Failures",
            value:
              channel === "email"
                ? count("all_bounces")
                : channel === "sms"
                  ? count("failed") + count("undelivered") + count("expired")
                  : count("failed"),
            description:
              channel === "email"
                ? "In-band and out-of-band bounces. Events are attributed to when they happened."
                : "Send or delivery failures. SMS includes undelivered and expired messages. Excludes rejected messages.",
          },
          {
            id: "accepted",
            title: channel === "email" ? "Sends accepted" : "Accepted",
            value: channel === "email" ? value(response, "sends_accepted") : count("accepted"),
            description:
              channel === "email"
                ? "Accepted email messages. One send can have multiple recipients, so this differs from recipient delivery counts."
                : "Messages accepted for sending after admission checks.",
          },
        ];
  return includeRates ? metrics : metrics.filter((metric) => !metric.rate);
}

export function channelTrends(channel: Channel, response: Values, grain: "day" | "hour", through = Infinity) {
  if (!Array.isArray(response.data) || response.data.length === 0)
    throw new Error("Bird returned an incomplete metric trend. Try refreshing.");
  // The APIs include zero-activity buckets. Never invent zeroes for missing data.
  const rows = response.data.map((row: unknown) => {
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw new Error("Bird returned an incomplete metric trend. Try refreshing.");
    const record = row as Values;
    const bucket = record.bucket;
    const format =
      grain === "day" ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
    const time =
      typeof bucket === "string" && format.test(bucket)
        ? Date.parse(grain === "day" ? `${bucket}T00:00:00` : bucket)
        : NaN;
    if (!Number.isFinite(time)) throw new Error("Bird returned an invalid metric date. Try refreshing.");
    // SMS and WhatsApp series contain counts, with rates on the summary only.
    const ordinal = grain === "day" ? Date.parse(`${bucket}T00:00:00Z`) : time;
    return { time, ordinal, metrics: channelMetrics(channel, record, false) };
  });
  rows.sort((a, b) => a.time - b.time);
  for (let i = 1; i < rows.length; i++) {
    const step = grain === "day" ? 24 * 60 * 60_000 : 60 * 60_000;
    if (rows[i].ordinal !== rows[i - 1].ordinal + step)
      throw new Error("Bird returned an incomplete metric trend. Try refreshing.");
  }
  const visible = rows.filter((row) => row.time <= through);
  if (!visible.length) throw new Error("Bird returned an incomplete metric trend. Try refreshing.");
  return visible[0].metrics.map((metric, index) => ({
    id: metric.id,
    points: visible.map((row) => ({
      time: row.time,
      value: row.metrics[index].value,
    })),
  }));
}

export function metricValue(metric: Metric): string {
  if (metric.value === null) return "N/A";
  return new Intl.NumberFormat(
    undefined,
    metric.rate ? { style: "percent", maximumFractionDigits: 1 } : { notation: "compact", maximumFractionDigits: 1 },
  ).format(metric.value);
}
