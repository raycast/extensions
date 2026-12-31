import { List, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listAllTasks } from "./lib/api/list-all-tasks";
import { listPerspectives } from "./lib/api/list-perspectives";
import { listPerspectiveTasks } from "./lib/api/list-perspectives-tasks";
import { TaskList } from "./lib/components/task-list";
import { ValidateRequirements } from "./lib/components/with-requirements";
import { GroupBy } from "./lib/components/task-list";

/** Dropdown value for All Tasks. Not a perspective name, so it can't clash with a custom perspective. */
const ALL_TASKS = "omnifocus-extension:all-tasks";
const ALL_TASKS_TITLE = "All Tasks";

type ViewMode = {
  perspective: string;
  groupBy: GroupBy;
};

function listTasks(perspective: string) {
  return perspective === ALL_TASKS ? listAllTasks() : listPerspectiveTasks(perspective);
}

/** The view to open with: the Default Perspective preference, or All Tasks when it's empty. */
function getDefaultPerspective(preference?: string) {
  // Any name is a perspective, even "All Tasks": a custom perspective can have that name.
  return preference?.trim() || ALL_TASKS;
}

export default function PerspectivesCommand() {
  // Everything below talks to OmniFocus, so only render it once the requirements check (installed + Pro)
  // has passed. Otherwise users without Pro get a generic load error instead of the explanation.
  return (
    <ValidateRequirements>
      <PerspectivesView />
    </ValidateRequirements>
  );
}

function PerspectivesView() {
  const preferences = getPreferenceValues<Preferences.ListTasks>();

  // Initialize view mode with preferences but maintain state during session
  const [viewMode, setViewMode] = useState<ViewMode>({
    perspective: getDefaultPerspective(preferences.defaultPerspective),
    groupBy: preferences.defaultGrouping || "none",
  });

  // Cached: the last loaded perspectives and tasks show immediately while fresh ones load.
  const {
    isLoading: perspectiveLoading,
    data: perspectives,
    error: perspectiveError,
  } = useCachedPromise(listPerspectives, []);
  const { isLoading, data, revalidate, error: taskError } = useCachedPromise(listTasks, [viewMode.perspective]);

  if (perspectiveError || taskError) {
    return (
      <List>
        <List.EmptyView title="Cannot get your perspectives or the associated tasks" />
      </List>
    );
  }

  const customNames = perspectives?.customPerspectives.map((p) => p.name);
  const builtInNames = perspectives?.names.filter((name) => !customNames?.includes(name));

  return (
    <TaskList
      isLoading={perspectiveLoading || isLoading}
      tasks={data}
      title={viewMode.perspective === ALL_TASKS ? ALL_TASKS_TITLE : viewMode.perspective}
      onTaskUpdated={async () => {
        await revalidate();
      }}
      isShowingDetail={preferences.showDetailsByDefault}
      groupBy={viewMode.groupBy}
      onGroupByChange={(groupBy) => setViewMode((current) => ({ ...current, groupBy }))}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Perspective"
          onChange={(perspective) => setViewMode((current) => ({ ...current, perspective }))}
          defaultValue={viewMode.perspective}
        >
          <List.Dropdown.Item title={ALL_TASKS_TITLE} value={ALL_TASKS} />

          <List.Dropdown.Section title="Built-in Perspectives">
            {builtInNames?.map((n) => (
              <List.Dropdown.Item key={n} title={n} value={n} />
            ))}
          </List.Dropdown.Section>

          <List.Dropdown.Section title="Custom Perspectives">
            {perspectives?.customPerspectives.map((p) => (
              <List.Dropdown.Item key={p.id} title={p.name} value={p.name} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    />
  );
}
