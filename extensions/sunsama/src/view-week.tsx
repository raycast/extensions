import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { withAccountCheck } from "./components/with-account-check";
import { useState } from "react";
import { AddObjectiveForm } from "./components/add-objective-form";
import { LoadErrorItem, LoadErrorView } from "./components/load-error-view";
import { SignOutAction } from "./components/sign-out-action";
import { TaskListItem } from "./components/task-list-item";
import {
  getObjectives,
  getTasksForWeek,
  setObjectiveCompleted,
} from "./lib/sunsama-client";
import { dayLabel, todayString } from "./lib/date";
import { AuthRequiredError, reportError, runWithToast } from "./lib/errors";
import { xShortcut } from "./lib/shortcuts";
import { escapeMarkdown } from "./lib/notes";
import { formatDuration } from "./lib/time";
import { Objective, Task } from "./lib/types";
import { workspaceSlug } from "./lib/urls";
import { useTaskDays } from "./lib/use-task-days";
import { parseWeekStart, weekStart } from "./lib/week";
import { useAccountPromise } from "./lib/use-account-promise";

/** "3 tasks · 2h 15m" for a day's header. */
function daySummary(tasks: Task[]): string {
  const planned = tasks.reduce((sum, t) => sum + (t.timeEstimate ?? 0), 0);
  const count = `${tasks.length} task${tasks.length === 1 ? "" : "s"}`;
  return planned > 0 ? `${count} · ${formatDuration(planned)}` : count;
}

function ViewWeek() {
  const {
    showCompleted,
    showDetails,
    workspaceUrl,
    useDeepLinks,
    weekStartsOn,
  } = getPreferenceValues<Preferences.ViewWeek>();
  const workspace = workspaceSlug(workspaceUrl);
  const today = todayString();
  const start = weekStart(today, parseWeekStart(weekStartsOn));

  const { days, isLoading, error, now, revalidate, actions } = useTaskDays(
    getTasksForWeek,
    start,
  );
  const {
    data: savedObjectives = [],
    isLoading: isLoadingObjectives,
    error: objectivesError,
    mutate: mutateObjectives,
    revalidate: revalidateObjectives,
  } = useAccountPromise(getObjectives, [today], {
    onError: (error) => reportError(error, "Failed to load objectives"),
  });

  // As with the tasks, nothing stays on screen after signing out.
  const objectives =
    objectivesError instanceof AuthRequiredError ? [] : savedObjectives;

  const [searchText, setSearchText] = useState("");
  const isSearching = searchText.trim().length > 0;

  function refresh() {
    revalidate();
    revalidateObjectives();
  }

  async function onToggleObjective(objective: Objective) {
    const completed = !objective.completed;
    await runWithToast(
      {
        pending: completed ? "Completing…" : "Marking incomplete…",
        success: completed ? "Objective completed" : "Marked incomplete",
        failure: "Failed to update objective",
      },
      () =>
        mutateObjectives(setObjectiveCompleted(objective.id, completed), {
          optimisticUpdate: (list) =>
            list?.map((o) => (o.id === objective.id ? { ...o, completed } : o)),
        }),
    );
  }

  const addObjective = (
    <Action.Push
      title="Add Objective"
      icon={Icon.BullsEye}
      // Not the usual New shortcut: on a task that adds subtasks.
      shortcut={xShortcut("n", "shift")}
      target={
        <AddObjectiveForm weekStartDay={start} onSaved={revalidateObjectives} />
      }
    />
  );
  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={refresh}
    />
  );
  const done = objectives.filter((o) => o.completed).length;

  return (
    <List
      isLoading={isLoading || isLoadingObjectives}
      isShowingDetail={showDetails}
      searchBarPlaceholder="Filter this week's objectives and tasks"
      onSearchTextChange={setSearchText}
      filtering
    >
      {error ? (
        <LoadErrorView
          title="Couldn't load tasks"
          error={error}
          onRetry={refresh}
          onSignOut={actions.onSignOut}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Sun}
          title={isSearching ? "Nothing found" : "Nothing left this week"}
          actions={
            <ActionPanel>
              {addObjective}
              {refreshAction}
              <SignOutAction onSignOut={actions.onSignOut} />
            </ActionPanel>
          }
        />
      )}
      <List.Section
        title="Objectives"
        subtitle={`${done} of ${objectives.length} completed`}
      >
        {objectivesError && !error && objectives.length === 0 && (
          <LoadErrorItem
            title="Couldn't load objectives"
            error={objectivesError}
            onRetry={refresh}
            onSignOut={actions.onSignOut}
            showDetails={showDetails}
          />
        )}
        {objectives.map((objective) => (
          <List.Item
            key={objective.id}
            icon={
              objective.completed
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : { source: Icon.BullsEye, tintColor: Color.SecondaryText }
            }
            title={objective.title}
            detail={
              showDetails && (
                <List.Item.Detail
                  markdown={`# ${escapeMarkdown(objective.title)}\n\n${objective.notes ?? "_No notes_"}`}
                />
              )
            }
            actions={
              <ActionPanel>
                <Action
                  title={
                    objective.completed
                      ? "Mark as Incomplete"
                      : "Mark as Completed"
                  }
                  icon={objective.completed ? Icon.Circle : Icon.Check}
                  onAction={() => onToggleObjective(objective)}
                />
                {addObjective}
                {refreshAction}
                <SignOutAction onSignOut={actions.onSignOut} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {error && objectives.length > 0 && (
        <List.Section title="Tasks">
          <LoadErrorItem
            title="Couldn't load tasks"
            error={error}
            onRetry={refresh}
            onSignOut={actions.onSignOut}
            showDetails={showDetails}
          />
        </List.Section>
      )}
      {days.map((day) => {
        const visible = day.tasks.filter((t) => showCompleted || !t.completed);
        return (
          <List.Section
            key={day.day}
            title={dayLabel(day.day, today)}
            subtitle={daySummary(visible)}
          >
            {visible.map((task) => (
              <TaskListItem
                key={task.id}
                task={task}
                day={day}
                visible={visible}
                isSearching={isSearching}
                objectives={objectives}
                actions={actions}
                revalidate={refresh}
                now={now}
                showDetails={showDetails}
                workspace={workspace}
                useDeepLinks={useDeepLinks}
                listActions={addObjective}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

export default withAccountCheck(ViewWeek, <List isLoading />);
