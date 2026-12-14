import { TaskList } from "./components/tasks/TaskList";

export default function ShowWaitingTasksCommand() {
  return <TaskList list="waiting" />;
}
