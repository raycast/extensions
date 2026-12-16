import { Widget } from "@raycast/api";
import { READINESS_BANDS, READINESS_UNAVAILABLE } from "../readiness";
import { useTrainingSnapshot } from "../widget-sources";
import { WidgetActions } from "../widget-actions";
import { widgetNotice } from "../widget-presentation";

export default function Readiness() {
  const state = useTrainingSnapshot();
  const readiness = state.value?.readiness;
  const available = readiness && Number.isFinite(readiness.score);
  const band = readiness ? READINESS_BANDS[readiness.band] : undefined;
  const notice = widgetNotice(state);
  const unavailable = state.value?.readinessUnavailable;
  return (
    <Widget.Gauges
      variant="dial"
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
        title="Readiness"
        subtitle={
          notice ??
          (unavailable
            ? READINESS_UNAVAILABLE[unavailable]
            : "Readiness unavailable")
        }
      />
      {available && (
        <Widget.Gauges.Item
          title="Readiness"
          subtitle={band?.label}
          value={`${Math.round(readiness.score)}%`}
          fraction={Math.min(1, Math.max(0, readiness.score / 100))}
          color={band?.color}
          isStale={Boolean(state.error)}
          tooltip={[notice, band?.advice].filter(Boolean).join(" · ")}
        />
      )}
    </Widget.Gauges>
  );
}
