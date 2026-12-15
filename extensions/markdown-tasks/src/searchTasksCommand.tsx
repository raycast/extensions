import { LaunchProps } from "@raycast/api";
import { SearchTasks } from "./components/tasks/SearchTasks";

export default function SearchTasksCommand(props: LaunchProps<{ arguments: Arguments.SearchTasksCommand }>) {
  return <SearchTasks initialSearch={props.fallbackText ?? props.arguments.query} />;
}
