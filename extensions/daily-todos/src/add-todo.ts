import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { addTodo } from "./storage";

type AddTodoArguments = { title: string; comment?: string };

export default async function Command(props: LaunchProps<{ arguments: AddTodoArguments }>) {
  const { title, comment } = props.arguments;
  if (!title.trim()) {
    await showToast({ style: Toast.Style.Failure, title: "Enter a title" });
    return;
  }
  try {
    await addTodo(title, comment);
    await showHUD("Added to today");
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not add todo", message: String(error) });
  }
}
