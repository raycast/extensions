import { useCachedPromise } from "@raycast/utils";
import TaskList from "./components/TaskList";
import { loadToday } from "./data";

export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(loadToday);
  return (
    <TaskList
      sections={data}
      isLoading={isLoading}
      revalidate={revalidate}
      error={error}
      searchBarPlaceholder="Filter today's tasks"
      emptyTitle="Nothing left for today"
      emptyDescription="Press ⌘N to add a task"
    />
  );
}
