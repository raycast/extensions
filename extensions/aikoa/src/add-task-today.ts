import { LaunchProps } from "@raycast/api";
import { addTask, TaskArguments } from "./lib/aikoa";

/** A task for today. Aikoa reads "today" in your own timezone, so it lands on the right day. */
export default async function Command(props: LaunchProps<{ arguments: TaskArguments }>) {
  await addTask(props.arguments, { path: "tasks", extra: { date: "today" }, expectDay: true }, "today");
}
