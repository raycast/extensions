import { TaskList } from "./components/tasks/TaskList";

export default function ShowTodayTasksCommand() {
  return <TaskList list="today" />;
}
