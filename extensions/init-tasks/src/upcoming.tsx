import { useCachedPromise } from "@raycast/utils";
import TaskList from "./components/TaskList";
import { loadUpcoming } from "./data";

export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(loadUpcoming);
  return (
    <TaskList
      sections={data}
      isLoading={isLoading}
      revalidate={revalidate}
      error={error}
      searchBarPlaceholder="Filter upcoming tasks"
      emptyTitle="Nothing planned"
      emptyDescription="Tasks with a date after today show here"
    />
  );
}
