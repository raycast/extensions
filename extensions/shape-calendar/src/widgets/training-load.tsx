import { Widget } from "@raycast/api";
import { useTrainingSnapshot } from "../widget-sources";
import { WidgetActions } from "../widget-actions";
import { widgetNotice } from "../widget-presentation";

export default function TrainingLoad() {
  const state = useTrainingSnapshot();
  const load = state.value?.load;
  const notice = widgetNotice(state);
  const unavailable =
    state.value?.loadUnavailable === "no_workouts"
      ? "Starts with your first workout"
      : "No scored training load yet";
  const tooltip = [
    notice,
    load ? `Load ratio ${load.ratio?.toFixed(2) ?? "unavailable"}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const metrics = load
    ? [
        { title: "Fitness", value: load.fitness },
        { title: "Fatigue", value: load.fatigue },
        { title: "Form", value: load.form },
      ]
    : [];
  return (
    <Widget.Stats
      isLoading={state.isLoading}
      actions={
        <WidgetActions
          command="training-status"
          title="Open Training Status"
          signedOut={state.signedOut}
          revalidate={state.revalidate}
        />
      }
    >
      <Widget.EmptyState
        title="Training Load"
        subtitle={notice ?? unavailable}
      />
      {metrics.map((metric) => (
        <Widget.Stats.Item
          key={metric.title}
          title={metric.title}
          value={
            Number.isFinite(metric.value)
              ? `${metric.title === "Form" && Math.round(metric.value) > 0 ? "+" : ""}${Math.round(metric.value)}`
              : "Unavailable"
          }
          isStale={Boolean(state.error)}
          tooltip={tooltip}
        />
      ))}
    </Widget.Stats>
  );
}
