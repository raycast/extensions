import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { withAccountCheck } from "./components/with-account-check";
import { useState } from "react";
import { LoadErrorView } from "./components/load-error-view";
import { SignOutAction } from "./components/sign-out-action";
import { TaskListItem } from "./components/task-list-item";
import { DayTasks, getObjectives, getTasksForDay } from "./lib/sunsama-client";
import { todayString } from "./lib/date";
import { workspaceSlug } from "./lib/urls";
import { useTaskDays } from "./lib/use-task-days";
import { useAccountPromise } from "./lib/use-account-promise";

// A dimmer, semi-transparent grey for the "nothing left to do" sun. Raycast
// boosts low-contrast tints back up by default, which would undo the
// transparency, so adjustContrast is turned off.
const DONE_TINT = {
  light: "rgba(0, 0, 0, 0.35)",
  dark: "rgba(255, 255, 255, 0.3)",
  adjustContrast: false,
};

const loadDay = async (day: string): Promise<DayTasks[]> => [
  await getTasksForDay(day),
];

function ViewToday() {
  const today = todayString();
  const { days, isLoading, error, now, revalidate, actions } = useTaskDays(
    loadDay,
    today,
  );
  // Only offered for linking, so failing to read them must not get in the way.
  const { data: objectives } = useAccountPromise(getObjectives, [today], {
    onError: () => undefined,
  });

  const { showCompleted, showDetails, workspaceUrl, useDeepLinks } =
    getPreferenceValues<Preferences.ViewToday>();
  const workspace = workspaceSlug(workspaceUrl);
  // Tasks arrive in Sunsama's day order; just optionally hide completed ones.
  const day = days[0];
  const ordered = day?.tasks ?? [];
  const tasks = ordered.filter((t) => showCompleted || !t.completed);

  const [searchText, setSearchText] = useState("");
  const isSearching = searchText.trim().length > 0;
  // Everything on the day is finished. With completed tasks hidden the list is
  // simply empty and the empty view says so; with them shown, the items are
  // still there, so the news goes in a section header above them.
  const allComplete = ordered.length > 0 && ordered.every((t) => t.completed);

  const items = tasks.map((task) => (
    <TaskListItem
      key={task.id}
      task={task}
      day={day}
      visible={tasks}
      isSearching={isSearching}
      objectives={objectives ?? []}
      actions={actions}
      revalidate={revalidate}
      now={now}
      showDetails={showDetails}
      workspace={workspace}
      useDeepLinks={useDeepLinks}
    />
  ));

  // With no row to act on, the list's own actions still need a home.
  const listActions = (
    <ActionPanel>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <SignOutAction onSignOut={actions.onSignOut} />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetails}
      searchBarPlaceholder="Filter today's tasks"
      onSearchTextChange={setSearchText}
      filtering
    >
      {error ? (
        <LoadErrorView
          title="Couldn't load tasks"
          error={error}
          onRetry={revalidate}
          onSignOut={actions.onSignOut}
        />
      ) : isSearching ? (
        <List.EmptyView
          icon={Icon.Sun}
          title="No tasks found"
          description="Maybe it's hiding in another day, or the backlog."
          actions={listActions}
        />
      ) : (
        <List.EmptyView
          icon={{ source: Icon.Sun, tintColor: DONE_TINT }}
          title="Done for the day"
          actions={listActions}
        />
      )}
      {allComplete ? (
        <List.Section
          title="Done for the day"
          subtitle={`${ordered.length} completed`}
        >
          {items}
        </List.Section>
      ) : (
        items
      )}
    </List>
  );
}

export default withAccountCheck(ViewToday, <List isLoading />);
