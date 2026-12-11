import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Widget,
  getPreferenceValues,
} from "@raycast/api";
import {
  MGDL,
  MINUTE_MS,
  Reading,
  STALE_MS,
  ago,
  formatReading,
  staleReason,
  threshold,
  toUnit,
} from "../lib/readings";
import { useReadings } from "../lib/useReadings";

// Readings come approx every five minutes. Draw a gap if two readings in a row are missing
const GAP_MS = 12 * MINUTE_MS;

// Raycast only allows so many points on a chart. Dots mode looks odd when trying to display
// over this number.
const MAX_CHART_POINTS = 120;

// Each reading on its own, with a gap after it. Raycast draws a lone point as a dot.
function asDots(readings: Reading[]): Widget.Charts.Point[] {
  return readings.flatMap((r) => [
    { time: r.time, value: r.value },
    { time: r.time + 1, value: null },
  ]);
}

function withGaps(readings: Reading[]): Widget.Charts.Point[] {
  const points: Widget.Charts.Point[] = [];
  readings.forEach((r, i) => {
    const prev = readings[i - 1];
    if (prev && r.time - prev.time > GAP_MS)
      points.push({ time: prev.time + 1, value: null });
    points.push({ time: r.time, value: r.value });
  });
  return points;
}

// Graph range label is static once set, doesn't need to be as readable.
// Color is close to the date color in the Schedule widget, for consistency
const TERTIARY_TEXT: Color.Dynamic = {
  light: "rgb(0, 0, 0, 0.4)",
  dark: "rgb(255, 255, 255, 0.4)",
  adjustContrast: false,
};

const DEFAULT_RANGE_HOURS = 3;

export default function ReadingsHistoryWidget() {
  const {
    unit = "mg/dL",
    low,
    high,
    range,
    style = "line",
    showAge = true,
    showRange = true,
  } = getPreferenceValues<Preferences.Widgets.ReadingsHistory>();
  const mmol = unit === "mmol/L";
  const lo = threshold(low, MGDL.defaultLow, mmol);
  const hi = threshold(high, MGDL.defaultHigh, mmol);
  const hours = parseInt(range ?? "") || DEFAULT_RANGE_HOURS;

  const { data, error, isLoading, revalidate } = useReadings(mmol);

  const actions = (
    <ActionPanel>
      <Action title="Refresh" onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {data && data.length > 0 && (
        <GlucoseChart
          readings={data}
          error={error}
          mmol={mmol}
          lo={lo}
          hi={hi}
          hours={hours}
          style={style}
          showAge={showAge}
          showRange={showRange}
          actions={actions}
        />
      )}
      <Widget.EmptyState
        title={error ? "Couldn't reach Dexcom" : "No readings"}
        subtitle={error?.message ?? "Nothing from Dexcom in the last 24 hours"}
      />
    </Widget.Charts>
  );
}

type GlucoseChartProps = {
  readings: Reading[];
  error: Error | undefined;
  mmol: boolean;
  lo: number;
  hi: number;
  hours: number;
  style: string;
  showAge: boolean;
  showRange: boolean;
  actions: Widget.Charts.Item.Props["actions"];
};

// The chart item, given at least one reading from the last day. The title and age show the latest reading even
// when it's older than the chart's range, which then draws no line.
function GlucoseChart({
  readings: data,
  error,
  mmol,
  lo,
  hi,
  hours,
  style,
  showAge,
  showRange,
  actions,
}: GlucoseChartProps) {
  const latest = data[data.length - 1];
  const now = Date.now();
  const start = now - hours * 60 * MINUTE_MS;
  const age = now - latest.time;
  const stale = age > STALE_MS || Boolean(error);
  const color =
    latest.value < lo
      ? Color.Red
      : latest.value > hi
        ? Color.Yellow
        : Color.Green;

  // Only the readings in range are drawn, and only they set the chart's height.
  const shown = data.filter((r) => r.time >= start);
  const values = shown.length > 0 ? shown.map((r) => r.value) : [latest.value];
  const chartBottom = Math.min(toUnit(MGDL.sensorMin, mmol), ...values);
  // Top of graph shouldn't always be maxed out at 400
  // The lowest possible graph height is the user's high threshold.
  // If any reading goes above that, the graph height is stepped up
  // 300 if possible, 400 if necessary.
  const highest = Math.max(...values);
  const midStep = toUnit(MGDL.chartStep, mmol);
  const maxStep = toUnit(MGDL.sensorMax, mmol);
  const preferredTop =
    highest <= hi ? hi : highest <= midStep ? midStep : maxStep;
  // Dexcom never reads above 400, so a high threshold above that still tops out at 400. The top never cuts off
  // a reading, and stays a little above the bottom, since Raycast ignores both limits unless max is above min.
  const chartTop = Math.max(
    Math.min(preferredTop, maxStep),
    highest,
    chartBottom + toUnit(MGDL.chartMinSpan, mmol),
  );

  // Labels on graph are toggled in settings. Age shows regardless of setting if reading is stale
  const accessories: Widget.Accessory[] = [];
  if (showAge || stale) {
    accessories.push({
      text: {
        value: ago(age),
        color: stale ? Color.Orange : Color.SecondaryText,
      },
      icon: stale ? { source: Icon.Clock, tintColor: Color.Orange } : undefined,
      tooltip: staleReason(error, stale),
    });
  }
  if (showRange) {
    accessories.push({
      text: { value: `${hours}h`, color: TERTIARY_TEXT },
      icon: { source: Icon.LineChart, tintColor: TERTIARY_TEXT },
    });
  }

  // Dots only when every reading fits, otherwise the line
  const dots = style === "dots" ? asDots(shown) : undefined;
  const points =
    dots && dots.length <= MAX_CHART_POINTS ? dots : withGaps(shown);

  return (
    <Widget.Charts.Item
      id="glucose"
      title={formatReading(latest)}
      accessories={accessories}
      color={color}
      points={points}
      start={start}
      end={now}
      min={chartBottom}
      max={chartTop}
      // Show the user's low threshold, unless above the high threshold
      referenceLine={latest.value < hi ? lo : hi}
      actions={actions}
    />
  );
}
