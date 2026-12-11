import { Widget } from "@raycast/api";
import { useRecoverySnapshot } from "../widget-sources";
import { WidgetActions } from "../widget-actions";
import { widgetNotice } from "../widget-presentation";
import { formatDuration } from "../utils";

const metrics = [
  { key: "sleepDurationSec", title: "Sleep", format: formatDuration },
  {
    key: "hrvMs",
    title: "HRV",
    format: (value: number) => `${Math.round(value)} ms`,
  },
  {
    key: "restingHR",
    title: "Resting HR",
    format: (value: number) => `${Math.round(value)} bpm`,
  },
];

export default function RecoverySnapshot() {
  const state = useRecoverySnapshot();
  const day = state.value?.days[0];
  const notice = widgetNotice(state);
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
        title="Recovery Snapshot"
        subtitle={notice ?? "No readings today"}
      />
      {day &&
        metrics.map((metric) => {
          const value = day.values[metric.key];
          const hasReading = value !== undefined && Number.isFinite(value);
          return (
            <Widget.Stats.Item
              key={metric.key}
              title={metric.title}
              value={hasReading ? metric.format(value) : "—"}
              isStale={Boolean(state.error)}
              tooltip={hasReading ? notice : "No reading today"}
            />
          );
        })}
    </Widget.Stats>
  );
}
