import { List, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useState } from "react";
import { listPerspectives } from "./lib/api/list-perspectives";
import { listPerspectiveTasks } from "./lib/api/list-perspectives-tasks";
import { TaskList } from "./lib/components/task-list";
import { ValidateRequirements } from "./lib/components/with-requirements";
import { GroupBy } from "./lib/components/task-list";

type ViewMode = {
  perspective: string;
  groupBy: GroupBy;
};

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
    perspective: preferences.defaultPerspective || "Inbox",
    groupBy: preferences.defaultGrouping || "none",
  });

  const {
    isLoading: perspectiveLoading,
    data: perspectives,
    error: perspectiveError,
  } = usePromise(() => listPerspectives());

  const listPerspectiveTasksMemo = useCallback((name: string) => listPerspectiveTasks(name), []);

  const {
    isLoading,
    data,
    revalidate,
    error: taskError,
  } = usePromise(listPerspectiveTasksMemo, [viewMode.perspective]);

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
      title={viewMode.perspective}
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
          <List.Dropdown.Section title="Built-in Perspectives">
            {builtInNames?.map((n) => <List.Dropdown.Item key={n} title={n} value={n} />)}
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
