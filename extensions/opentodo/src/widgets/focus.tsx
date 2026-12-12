import {
  Action,
  ActionPanel,
  Color,
  Icon,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { triggerMenuBarRefresh } from "../hooks/useMenuBarConfig";
import { useWidgetData } from "../hooks/useWidgetData";
import { safeText } from "../lib/e2ee";
import { widgetFocus } from "../lib/widgets";

export default function Focus() {
  const { data, partitioner, error, isLoading, mutate, revalidate } =
    useWidgetData({}, true);
  const focus =
    data && partitioner && !error
      ? widgetFocus(partitioner, data.tasks, data.running, data.pinnedId)
      : undefined;
  const running = focus?.running;
  const title = safeText(focus?.task.title, "Focus");
  const end = running?.focus?.plannedEndAt;
  return (
    <Widget.Timer
      isLoading={isLoading}
      title={title}
      subtitle={running?.focus?.mode ?? "Tracking time"}
      color={Color.Green}
      startedAt={end ? undefined : running?.startedAt}
      endsAt={end ?? undefined}
      duration={end && running ? end - running.startedAt : undefined}
      actions={
        <ActionPanel>
          <Action
            title="Open Time Tracking"
            icon={Icon.Clock}
            onAction={() =>
              launchCommand({
                name: "time-tracker",
                type: LaunchType.UserInitiated,
              })
            }
          />
          {focus && (
            <Action
              title={running ? "Stop Timer" : "Start Timer"}
              icon={running ? Icon.Stop : Icon.Play}
              onAction={async () => {
                const client = getOpenTodoClient();
                const startedAt = Date.now();
                await mutate(
                  running
                    ? client.stopTimer()
                    : client.startTimer(focus.task.id),
                  {
                    optimisticUpdate: (prev) =>
                      prev && {
                        ...prev,
                        running: running
                          ? null
                          : {
                              id: "starting",
                              taskId: focus.task.id,
                              startedAt,
                              endedAt: null,
                            },
                      },
                    rollbackOnError: true,
                  },
                );
                triggerMenuBarRefresh();
              }}
            />
          )}
          <Action
            title="Refresh Focus"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          error ? "Could not load focus" : focus ? title : "No focus session"
        }
        subtitle={
          error
            ? "Refresh to try again"
            : focus
              ? "Pinned · Ready to start"
              : "Pin a task or start a timer"
        }
      />
    </Widget.Timer>
  );
}
