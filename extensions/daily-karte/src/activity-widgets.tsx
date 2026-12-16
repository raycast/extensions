import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  Toast,
  environment,
  showToast,
  type LaunchProps,
} from "@raycast/api";
import { useState } from "react";
import { signInWidget } from "./auth";
import { useLoad } from "./components";
import { loadLiveWeek } from "./lib/activity-runtime";
import { activitySVG, widgetNames, type ChartView, type WidgetView } from "./lib/activity-svg";
import { chartDate, miniDuration, share, shortDay, type ActivityViews } from "./lib/activity-views";
import { markdownText } from "./lib/presentation";

const variants = ["mosaic", "week"] as const;
const icons = { mosaic: Icon.AppWindowGrid3x3, week: Icon.StackedBars3 };
const keys = ["1", "2"] as const;
const safe = (name: string) => markdownText(name.trim().replace(/\s+/gu, " "));
function body(v: ActivityViews, view: ChartView, withContext = true) {
  const d = v.today;
  const date = withContext ? "**" + chartDate(d.date) + " · My activities**" : "";
  if (view === "mosaic") {
    const times = d.spans
      .toSorted((a, b) => a.start - b.start || a.end - b.end)
      .slice(0, 36)
      .map((s) => "- **" + d.displayClock(s.start) + "–" + d.displayClock(s.end) + "** · " + safe(s.activity.name));
    const points = d.points
      .toSorted((a, b) => a.end - b.end)
      .slice(0, 16)
      .map((p) => "- **" + d.displayClock(p.end) + "** · " + safe(p.activity.name) + " · not timed");
    return [
      date,
      "Each tile is one local clock slot. Its icon represents the longest recorded activity in that slot. The strip shows actual time, including unlogged gaps. Neutral overlap bands mark simultaneous estimates.",
      "**" + miniDuration(d.coverage) + " clock coverage · " + miniDuration(d.logged) + " estimated in total.**",
      [...times, ...points].join("\n"),
      d.spans.length > 36 || d.points.length > 16
        ? "More records contribute to the chart; the text list is shortened."
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  if (view === "mix") {
    return [
      date,
      "Share of total estimated activity duration, not share of the clock. Untimed records are excluded. Percentages are rounded independently.",
      d.points.length ? "**" + d.points.length + " untimed**" : "",
      d.amounts
        .slice(0, 36)
        .map((a) => "- **" + safe(a.name) + "** · " + miniDuration(a.ms) + " · " + share(a.ms, d.logged))
        .join("\n"),
      d.amounts.length > 36 ? "Some smaller categories are grouped in Other." : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  return [
    date,
    "The seven days use one scale. Durations are clipped to each local date; overlapping activity durations are additive. ◇ is an untimed record. A future date has no value, not zero.",
    v.week
      .map((day) => {
        const label = shortDay(day.date) + " " + chartDate(day.date);
        if (day.state === "future") return "- **" + label + "** · Not yet";
        const r = day.value;
        const amounts = r.amounts.slice(0, 8).map((a) => safe(a.name) + " " + miniDuration(a.ms));
        if (r.amounts.length > 8) amounts.push("+" + (r.amounts.length - 8) + " activities");
        return (
          "- **" +
          label +
          "** · " +
          miniDuration(r.logged) +
          " timed" +
          (r.points.length ? " · " + r.points.length + " untimed" : "") +
          (amounts.length ? " · " + amounts.join(", ") : "")
        );
      })
      .join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}
type Controls = { view: WidgetView; switchView: (v: WidgetView) => void };
function actions(c: Controls, refresh: () => void) {
  return (
    <ActionPanel>
      <ActionPanel.Section title="Activity Views">
        {variants.map((v, i) => (
          <Action
            key={v}
            title={widgetNames[v]}
            icon={icons[v]}
            shortcut={{ modifiers: ["cmd"], key: keys[i] }}
            onAction={() => c.switchView(v)}
          />
        ))}
      </ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
    </ActionPanel>
  );
}
function View({ data, controls, refresh }: { data: ActivityViews; controls: Controls; refresh: () => void }) {
  const view = controls.view;
  const dark = environment.appearance === "dark";
  const picture = (chart: ChartView, alt: string) =>
    "![" + alt + "](data:image/svg+xml;base64," + Buffer.from(activitySVG(data, chart, dark)).toString("base64") + ")";
  const markdown =
    view === "mosaic"
      ? [picture("mosaic", "Day Mosaic"), body(data, "mosaic")].join("\n\n")
      : [
          picture("week", "Seven-day activity stack"),
          picture("mix", "Today’s activity shares"),
          "# Today’s Activity Mix",
          body(data, "mix"),
          "# Week Stack",
          body(data, "week", false),
        ].join("\n\n");
  return <Detail navigationTitle={widgetNames[view]} markdown={markdown} actions={actions(controls, refresh)} />;
}
function Live({ controls }: { controls: Controls }) {
  const { value, error, loading, refresh } = useLoad(loadLiveWeek);
  if (error)
    return (
      <Detail
        navigationTitle={widgetNames[controls.view]}
        markdown="# Couldn’t Load Activities\n\nCheck your connection and try again."
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
          </ActionPanel>
        }
      />
    );
  if (loading && value === undefined) return <Detail isLoading navigationTitle={widgetNames[controls.view]} />;
  if (!value)
    return (
      <Detail
        navigationTitle={widgetNames[controls.view]}
        markdown="# Signed Out\n\nSign in with the same Google account you use for Daily Karte."
        actions={
          <ActionPanel>
            <Action
              title="Sign in to Daily Karte"
              icon={Icon.Person}
              onAction={async () => {
                try {
                  await signInWidget();
                  refresh();
                } catch {
                  await showToast({ style: Toast.Style.Failure, title: "Could Not Sign In to Daily Karte" });
                }
              }}
            />
          </ActionPanel>
        }
      />
    );
  return <View data={value} controls={controls} refresh={refresh} />;
}
export default function ActivityWidgets({ launchContext }: LaunchProps<{ launchContext?: { view?: WidgetView } }>) {
  const [view, setView] = useState<WidgetView>(launchContext?.view === "mosaic" ? "mosaic" : "week");
  return <Live controls={{ view, switchView: setView }} />;
}
