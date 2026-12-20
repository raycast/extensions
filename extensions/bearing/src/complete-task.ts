import { LaunchProps } from "@raycast/api";
import { call, read, run, Task } from "./bearing";

/** Completes the task a widget or the menu bar passed in, or the first open task whose title contains the words typed. */
export default (
  props: LaunchProps<{ arguments: Arguments.CompleteTask; launchContext?: Pick<Task, "id" | "title"> }>,
) =>
  run("Couldn't complete the task", async () => {
    let t = props.launchContext;
    if (!t?.id) {
      const q = props.arguments.task.trim().toLowerCase();
      t = (await read<Task[]>("list_tasks")).find((x) => !x.done && x.title.toLowerCase().includes(q));
      if (!t) throw new Error(`No open task matches “${props.arguments.task}”`);
    }
    await call("complete_task", { id: t.id });
    return `Completed ${t.title}`;
  });
