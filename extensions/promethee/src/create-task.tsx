import { TaskForm } from "./components/task-form";

export default function Command(props: { arguments?: { text?: string } }) {
  return <TaskForm initialText={props.arguments?.text} />;
}
