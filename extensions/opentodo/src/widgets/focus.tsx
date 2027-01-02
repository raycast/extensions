import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openCommandPreferences,
  Widget,
} from "@raycast/api";
import { SERVER_UPDATE_TITLE, ServerUpdateRequiredError } from "../api/errors";
import { useEffect, useReducer } from "react";
import { useFocusTimer } from "../hooks/useFocusTimer";
import { useWidgetData } from "../hooks/useWidgetData";
import { getLocalToday } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { blockEnd, focusChoices } from "../lib/focus";
import { getFocusWebUrl } from "../lib/urls";
import { widgetFocus } from "../lib/widgets";

const minute = 60_000;
const presets = [15, 25, 45, 60];

export default function Focus() {
  const prefs = getPreferenceValues<Preferences.Widgets.Focus>();
  const core = useWidgetData(prefs, true);
  const timer = useFocusTimer();
  const { data, partitioner, scope } = core;
  const { entry, block, offset } = timer;
  const error = core.error || timer.error;
  const duration =
    prefs.mode === "open" ? null : Number(prefs.duration) * minute;
  const label = duration
    ? `Start ${prefs.duration} min`
    : "Start Open-Ended Timer";
  const choices =
    data && partitioner && scope?.workspaceId
      ? focusChoices(
          partitioner,
          data,
          { workspaceId: scope.workspaceId, projectId: scope.projectId },
          getLocalToday(),
          prefs.suggest,
        )
      : undefined;
  const selected = choices?.selected;
  const active =
    data && partitioner && entry && scope?.workspaceId
      ? widgetFocus(partitioner, data.tasks, entry, {
          workspaceId: scope.workspaceId,
          projectId: scope.projectId,
        })
      : undefined;
  const hasPausedBlock = !entry && block?.entryId === null;
  const paused = hasPausedBlock
    ? choices?.tasks.find((t) => t.id === block.taskId)
    : undefined;
  const task = entry ? active : hasPausedBlock ? paused : selected;
  const title = safeText(task?.title, "Focus");
  const end =
    entry && block ? blockEnd(block, entry) : entry?.focus?.plannedEndAt;
  const elapsed = block?.elapsedMs ?? 0;
  const expired = end != null && end <= Date.now() + offset;
  // Raycast ticks the clock itself. Update the actions once when time runs out.
  const [, redraw] = useReducer((tick: number) => tick + 1, 0);
  useEffect(() => {
    if (!block || !end || expired) return;
    const timeout = setTimeout(redraw, Math.max(0, end - offset - Date.now()));
    return () => clearTimeout(timeout);
  }, [block, end, offset, expired]);
  const filterError =
    scope?.error ??
    (hasPausedBlock && !paused
      ? "Paused task outside filter"
      : !entry && choices?.disabled
        ? "Focus or time tracking disabled"
        : undefined);
  const available = !error && !filterError;
  const pausedAt = available && paused ? Date.now() : undefined;
  const startedAt =
    pausedAt !== undefined
      ? pausedAt - elapsed
      : available && active && entry
        ? entry.startedAt - offset - elapsed
        : undefined;
  const endsAt =
    pausedAt !== undefined && block?.durationMs
      ? pausedAt + block.durationMs - elapsed
      : available && active && end
        ? end - offset
        : undefined;
  const idle = available && !entry && !block;
  const refresh = (
    <Action
      title="Refresh Focus"
      icon={Icon.ArrowClockwise}
      onAction={async () => {
        await Promise.all([core.revalidate(), timer.revalidate()]);
      }}
    />
  );
  const tracker = (
    <Action
      title="Open Time Tracking"
      icon={Icon.Clock}
      onAction={() =>
        launchCommand({ name: "time-tracker", type: LaunchType.UserInitiated })
      }
    />
  );
  const choose =
    idle && choices?.tasks.length ? (
      <ActionPanel.Submenu title="Choose Task" icon={Icon.List}>
        {choices.tasks.map((t) => (
          <Action
            key={t.id}
            title={safeText(t.title, "Untitled Task")}
            icon={Icon.Play}
            onAction={() => timer.start(t, duration)}
          />
        ))}
      </ActionPanel.Submenu>
    ) : undefined;
  const manage =
    active && entry?.focus ? (
      <Action.OpenInBrowser
        title="Manage in OpenTodo"
        url={getFocusWebUrl(prefs.serverUrl, active.id)}
      />
    ) : undefined;
  const primary = error ? (
    error instanceof ServerUpdateRequiredError ? null : (
      tracker
    )
  ) : filterError ? (
    <Action
      title="Configure Focus"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  ) : entry ? (
    (manage ?? tracker)
  ) : paused && block ? (
    <Action
      title="Resume Focus"
      icon={Icon.Play}
      onAction={() => timer.resume(paused)}
    />
  ) : selected ? (
    <Action
      title={duration ? `Start ${prefs.duration} Minutes` : label}
      icon={Icon.Play}
      onAction={() => timer.start(selected, duration)}
    />
  ) : (
    (choose ?? (
      <Action
        title="Create Task"
        icon={Icon.Plus}
        onAction={() =>
          launchCommand({ name: "create-task", type: LaunchType.UserInitiated })
        }
      />
    ))
  );

  const empty =
    error instanceof ServerUpdateRequiredError
      ? [SERVER_UPDATE_TITLE, "Refresh after updating"]
      : error
        ? ["Could not load focus", "Refresh to try again"]
        : filterError
          ? [filterError, "Configure Focus"]
          : entry && !active
            ? ["Timer unavailable", "Open Time Tracking"]
            : paused
              ? [title, "Paused · Resume focus"]
              : selected
                ? [title, `▶ ${label}`]
                : choose
                  ? ["Choose a task", label]
                  : ["Create a task", "Start focusing on your next task"];

  return (
    <Widget.Timer
      isLoading={core.isLoading || timer.isLoading}
      title={title}
      subtitle={
        entry?.focus?.mode ??
        (paused
          ? "Paused · Resume focus"
          : expired
            ? "Time’s up · Finish or extend"
            : block
              ? "Focusing"
              : "Tracking time")
      }
      startedAt={endsAt === undefined ? startedAt : undefined}
      endsAt={endsAt}
      pausedAt={pausedAt}
      duration={endsAt && startedAt ? endsAt - startedAt : undefined}
      color={expired ? Color.Orange : Color.Green}
      actions={
        <ActionPanel>
          {primary}
          {refresh}
          {available && active && !entry?.focus && (
            <>
              {block && !expired && (
                <Action
                  title="Pause Focus"
                  icon={Icon.Pause}
                  onAction={() => timer.finish(true)}
                />
              )}
              <Action
                title={block ? "Finish Focus" : "Stop Timer"}
                icon={Icon.Stop}
                onAction={() => timer.finish()}
              />
            </>
          )}
          {!error && hasPausedBlock && (
            <Action
              title="Finish Paused Focus"
              icon={Icon.Stop}
              onAction={() => timer.finish()}
            />
          )}
          {available && (paused || active) && !!block?.durationMs && (
            <Action
              title="Extend by 5 Minutes"
              icon={Icon.Plus}
              onAction={timer.extend}
            />
          )}
          {idle && selected && (
            <>
              {presets
                .filter((n) => n * minute !== duration)
                .map((n) => (
                  <Action
                    key={n}
                    title={`Start ${n} Minutes`}
                    icon={Icon.Play}
                    onAction={() => timer.start(selected, n * minute)}
                  />
                ))}
              {duration !== null && (
                <Action
                  title="Start Open-Ended Timer"
                  icon={Icon.Play}
                  onAction={() => timer.start(selected, null)}
                />
              )}
              {choose}
            </>
          )}
          {primary && primary !== tracker && tracker}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty[0]} subtitle={empty[1]} />
    </Widget.Timer>
  );
}
