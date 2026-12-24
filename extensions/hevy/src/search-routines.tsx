import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAllRoutines } from "./lib/api";
import RoutineListItem from "./components/RoutineListItem";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(getAllRoutines);

  if (error) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn’t Load Routines"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading}>
      {data?.map((routine) => (
        <RoutineListItem key={routine.id} routine={routine} />
      ))}
    </List>
  );
}
