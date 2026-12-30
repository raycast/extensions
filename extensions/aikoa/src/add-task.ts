import { LaunchProps } from "@raycast/api";
import { addTask, TaskArguments } from "./lib/aikoa";

/** A task with no day yet: it waits in Anytime. */
export default async function Command(props: LaunchProps<{ arguments: TaskArguments }>) {
  await addTask(props.arguments, { path: "tasks/inbox" }, "Anytime");
}
