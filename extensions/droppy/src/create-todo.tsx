import { LaunchProps, showHUD } from "@raycast/api";
import { tool } from "./lib/droppy";
import { runInBackground } from "./lib/feedback";

type ToDo = { id: string; title: string };

export default async function Command(props: LaunchProps<{ arguments: Arguments.CreateTodo }>) {
  const title = props.arguments.title.trim();
  if (!title) {
    await showHUD("Type a to-do first");
    return;
  }
  // todo_create takes the due date as its own ISO argument, not in the title, so the title goes in as typed.
  await runInBackground(
    (created: ToDo) => `Added “${created.title || title}” to your to-dos`,
    () => tool<ToDo>("todo_create", { title }),
  );
}
