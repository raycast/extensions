import { LaunchProps, showHUD } from "@raycast/api";
import { create } from "./api";
import { quick } from "./tasks";
import { explain } from "./feedback";
export default async function QuickAdd({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.QuickAdd }>) {
  try {
    const input = quick(args.task);
    await create(input);
    const when = input.due_date
      ? new Date(input.due_date).toLocaleString(undefined, {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : "";
    await showHUD(when ? "Task added · " + when : "Task added to Mocha");
  } catch (error) {
    await showHUD(explain(error));
  }
}
