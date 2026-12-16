import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { signInWidget } from "../auth";
import { activityIcon, useLoad } from "../components";
import { loadDayWidget, loadWeekWidget } from "../lib/activity-runtime";
import { overviewBarArtwork, widgetNames, type WidgetView } from "../lib/activity-svg";
import {
  dayBuckets,
  miniDuration,
  overviewRanks,
  prioritizedBands,
  shortDay,
  topBuckets,
  type ActivityViews,
} from "../lib/activity-views";
import { activityActionError } from "../lib/http";

async function open(view: WidgetView) {
  try {
    await launchCommand({ name: "activity-widgets", type: LaunchType.UserInitiated, context: { view } });
  } catch (error) {
    await showFailureToast(activityActionError(error, "open"), { title: "Could Not Open Activity Widgets" });
  }
}
function mosaicRows(data: ActivityViews) {
  const day = data.today;
  return [
    {
      id: "today",
      title: miniDuration(day.logged),
      subtitle: "Today",
      icon: Icon.Clock,
      accessories: day.points.length ? [{ text: "◇ " + day.points.length, tooltip: "Records with no duration" }] : [],
    },
    ...prioritizedBands(day).map((b) => ({
      id: String(b.start),
      title: b.label,
      accessories: b.hours.map((h) => ({
        icon: h.dominant
          ? activityIcon(h.dominant)
          : h.state === "future"
            ? Icon.Circle
            : h.untimed.length
              ? Icon.Dot
              : Icon.Minus,
        tooltip:
          h.clock +
          "–" +
          h.endClock +
          " · " +
          (h.state === "future"
            ? "Not yet"
            : (h.amounts.length
                ? h.amounts.map((a) => a.name + " " + miniDuration(a.ms)).join(" · ")
                : "No timed activities") + (h.untimed.length ? " · " + h.untimed.length + " untimed" : "")),
      })),
    })),
  ];
}
function overviewRows(data: ActivityViews) {
  const ranks = overviewRanks(data.today);
  const buckets = topBuckets(data.recentAmounts);
  return data.recent.map((day, index) => {
    const d = day.value;
    const light = overviewBarArtwork(day, buckets, data.recentCeiling, false);
    const dark = overviewBarArtwork(day, buckets, data.recentCeiling, true);
    const weekday = shortDay(day.date);
    const parts = dayBuckets(d.amounts, buckets).map((g) => g.name + " " + miniDuration(g.ms));
    const dayTooltip = [
      weekday + " " + day.date.slice(5),
      miniDuration(d.logged) + " timed",
      ...(d.points.length ? [d.points.length + " untimed"] : []),
      ...parts,
      "Scale: " + miniDuration(data.recentCeiling),
    ].join(" · ");
    const a = ranks[index];
    const tooltip = a
      ? [a.name, miniDuration(a.ms), a.percent + " of today’s timed duration"].join(" · ")
      : "No timed activities today";
    return {
      id: "overview-" + day.date,
      title: a?.percent ?? (!ranks.length && index === 0 ? "—" : ""),
      subtitle: a?.name ?? (!ranks.length && index === 0 ? "Today" : undefined),
      icon: a ? { value: activityIcon(a), tooltip } : undefined,
      accessories: [
        ...light.map((source, i) => ({ icon: { source: { light: source, dark: dark[i] } }, tooltip: dayTooltip })),
        { text: weekday.slice(0, 2), tooltip: dayTooltip },
      ],
    };
  });
}
const tables = { mosaic: mosaicRows, week: overviewRows };
export function ActivityWidget({ view }: { view: WidgetView }) {
  const { value, error, loading, refresh } = useLoad(view === "week" ? loadWeekWidget : loadDayWidget);
  const openAction = <Action title={"Open " + widgetNames[view]} icon={Icon.Eye} onAction={() => open(view)} />;
  const reload = <Action title={error ? "Try Again" : "Refresh"} icon={Icon.ArrowClockwise} onAction={refresh} />;
  const signIn = (
    <Action
      title="Sign in to Daily Karte"
      icon={Icon.Person}
      onAction={async () => {
        try {
          await signInWidget();
          refresh();
        } catch (error) {
          await showFailureToast(activityActionError(error, "sign-in"), { title: "Could Not Sign In to Daily Karte" });
        }
      }}
    />
  );
  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={loading}
      actions={
        <ActionPanel>
          {value && !error ? openAction : null}
          {value || error ? reload : null}
          {value === null && !error ? signIn : null}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn’t Load Activities" : value === null ? "Signed Out" : "No Activities"}
        subtitle={
          error
            ? "Check your connection and try again"
            : value === null
              ? "Sign in with your Daily Karte Google account"
              : "No records in this time range"
        }
      />
      {!error && value && tables[view](value).map((r) => <Widget.List.Item key={r.id} {...r} />)}
    </Widget.List>
  );
}
