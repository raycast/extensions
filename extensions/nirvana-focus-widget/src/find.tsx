import { TaskList } from "./lib/task-list";
export default function Find() {
  return <TaskList launchContext={{ slot: "find" }} />;
}
