import { Cache } from "@raycast/api";
import { asOfToMs, LiveMarket } from "./nepse";

// The public pages only give the current NEPSE value, so the widget keeps today's
// readings in Raycast's Cache and draws its own intraday line from them.
const cache = new Cache({ namespace: "nepse-intraday" });

type Series = { day: string; points: { time: number; value: number }[] };

export function recordIntraday(data: LiveMarket): Series["points"] {
  const day = data.asOf.slice(0, 10);
  const stored = cache.get("series");
  let series: Series = stored ? JSON.parse(stored) : { day, points: [] };
  if (series.day !== day) series = { day, points: [] };

  const time = asOfToMs(data.asOf);
  const last = series.points.at(-1);
  if (!last || last.time < time) {
    series.points.push({ time, value: data.nepse.value });
    cache.set("series", JSON.stringify(series));
  }
  return series.points;
}
