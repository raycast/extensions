import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { computeDeepWorkTimer, formatShortTime } from "../lib/format";
import { useSnapshot } from "../lib/use-snapshot";
import {
  OpenLittleMonkAction,
  WidgetAuthOrErrorActions,
  safeLaunchCommand,
  widgetEmptyStateForStatus,
} from "../lib/widget-helpers";

export default function DeepWorkWidget() {
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 30_000,
  });

  const running = status === "ready" ? (snapshot?.running ?? null) : null;
  const next = status === "ready" ? (snapshot?.nextDeepWork ?? null) : null;
  const timer = running ? computeDeepWorkTimer(running) : null;

  const subtitle = running
    ? running.pausedAt
      ? "Paused"
      : timer?.isBellReached
        ? "Bell reached — finish or stay in Little Monk"
        : `${running.plannedMinutes} min session`
    : undefined;

  const actions =
    status !== "ready" ? (
      <WidgetAuthOrErrorActions status={status} onSignIn={signInAndRefresh} onRefresh={refresh} />
    ) : running ? (
      <ActionPanel>
        <OpenLittleMonkAction
          title="Open Running Session"
          destination={{ kind: "session", id: running.sessionId, taskId: running.taskId }}
          useNativeApp={useNativeApp}
          icon={Icon.Clock}
        />
        {useNativeApp ? (
          <OpenLittleMonkAction
            title="Park a Thought"
            destination={{ kind: "park" }}
            useNativeApp={true}
            icon={Icon.PlusCircle}
          />
        ) : (
          <Action
            title="Quick Capture"
            icon={Icon.PlusCircle}
            onAction={() => safeLaunchCommand("quick-capture", "Couldn't open Quick Capture")}
          />
        )}
        <OpenLittleMonkAction title="Open Today" destination={{ kind: "today" }} useNativeApp={useNativeApp} />
        <Action
          title="Open Today in Raycast"
          icon={Icon.List}
          onAction={() => safeLaunchCommand("today", "Couldn't open Today")}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      </ActionPanel>
    ) : (
      <ActionPanel>
        <OpenLittleMonkAction
          title={next ? "Settle In for Next Session" : "Open Today"}
          destination={next ? { kind: "start-next" } : { kind: "today" }}
          useNativeApp={useNativeApp}
          icon={Icon.Play}
        />
        <Action
          title="Add Task"
          icon={Icon.Plus}
          onAction={() => safeLaunchCommand("add-task", "Couldn't open Add Task")}
        />
        <Action
          title="Open Today in Raycast"
          icon={Icon.List}
          onAction={() => safeLaunchCommand("today", "Couldn't open Today")}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      </ActionPanel>
    );

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={running?.title ?? "Deep Work"}
      subtitle={subtitle}
      endsAt={timer?.endsAtMs}
      duration={timer?.durationMs}
      pausedAt={timer?.pausedAtMs ?? undefined}
      color={running?.pausedAt ? Color.SecondaryText : Color.Orange}
      actions={actions}
    >
      {widgetEmptyStateForStatus(status, errorMessage, {
        title: next ? `Next: ${next.title}` : "No session running",
        subtitle: next ? `${formatShortTime(next.start)} · ${next.minutes} min` : "Open Little Monk to settle in",
      })}
    </Widget.Timer>
  );
}
