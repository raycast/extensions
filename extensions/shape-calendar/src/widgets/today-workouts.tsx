import { Color, Icon, Widget } from "@raycast/api";
import { sportIcons, sportNames } from "../constants";
import { formatDistance, formatDuration } from "../utils";
import { WidgetActions } from "../widget-actions";
import { workoutDayLabel } from "../widget-agenda";
import { widgetNotice } from "../widget-presentation";
import { useTodayWorkouts } from "../widget-sources";

export default function TodayWorkouts() {
  const state = useTodayWorkouts();
  const notice = widgetNotice(state);
  const activities = state.value?.activities ?? [];
  const total = state.value?.total ?? activities.length;
  const next = state.value?.next;
  // Native widgets support twelve items. Keep a visible link to the remaining
  // workouts rather than silently dropping them if the day is unusually full.
  const available = next ? 11 : 12;
  const todayVisible =
    total > available ? activities.slice(0, available - 1) : activities;
  const visible = next ? [...todayVisible, next] : todayVisible;
  const actions = (
    <WidgetActions
      command="this-week"
      title="Open Workouts"
      signedOut={state.signedOut}
      revalidate={state.revalidate}
    />
  );
  return (
    <Widget.List layout="tiles" isLoading={state.isLoading} actions={actions}>
      <Widget.EmptyState
        title="Today & Next"
        subtitle={notice ?? "No workouts today or planned ahead"}
      />
      {visible.map((activity) => {
        const dayLabel = workoutDayLabel(activity.date, state.value!.day);
        const when = activity.id === next?.id ? `Next · ${dayLabel}` : dayLabel;
        const status = activity.completed ? "Completed" : "Planned";
        const summary = [
          activity.distance != null && activity.distance > 0
            ? formatDistance(activity.distance)
            : undefined,
          activity.duration != null && activity.duration > 0
            ? formatDuration(activity.duration)
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ");
        const stats = [
          summary,
          activity.load != null
            ? `${Math.round(activity.load)} training load`
            : undefined,
          activity.heartRate != null
            ? `${Math.round(activity.heartRate)} bpm average heart rate`
            : undefined,
          activity.power != null
            ? `${Math.round(activity.power)} W average power`
            : undefined,
        ].filter(Boolean);
        const tooltip = [when, status, ...stats, notice]
          .filter(Boolean)
          .join(" · ");
        return (
          <Widget.List.Item
            key={activity.id}
            id={activity.id}
            title={activity.title}
            subtitle={[when, summary].filter(Boolean).join(" · ")}
            icon={{
              value: {
                source: sportIcons[activity.sportType] ?? Icon.Heartbeat,
                tintColor: activity.completed
                  ? Color.Green
                  : Color.SecondaryText,
              },
              tooltip: `${sportNames[activity.sportType] ?? "Workout"} · ${tooltip}`,
            }}
            accessories={
              activity.load != null
                ? [
                    {
                      icon: Icon.Bolt,
                      text: String(Math.round(activity.load)),
                      tooltip,
                    },
                  ]
                : stats.length > 1
                  ? [{ icon: Icon.BarChart, tooltip }]
                  : []
            }
            actions={
              <WidgetActions
                command="search-workouts"
                title="Open Workout"
                activityId={activity.id}
                signedOut={state.signedOut}
                revalidate={state.revalidate}
              />
            }
          />
        );
      })}
      {total > todayVisible.length && (
        <Widget.List.Item
          id="more-workouts"
          title={`${total - todayVisible.length} more workouts today`}
          icon={Icon.Ellipsis}
          actions={actions}
        />
      )}
    </Widget.List>
  );
}
