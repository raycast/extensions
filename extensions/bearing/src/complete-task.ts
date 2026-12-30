import { LaunchProps } from "@raycast/api";
import { call, read, run, Task } from "./bearing";

/** Completes the task a widget or the menu bar passed in, or the one open task whose title matches the words typed. */
export default (
  props: LaunchProps<{ arguments: Arguments.CompleteTask; launchContext?: Pick<Task, "id" | "title"> }>,
) =>
  run("Couldn't complete the task", async () => {
    let t = props.launchContext;
    if (!t?.id) {
      const q = props.arguments.task.trim().toLowerCase();
      if (!q) throw new Error("Type part of the task's title");
      const found = await read<Task[]>("list_tasks", { query: q });
      const exact = found.filter((x) => x.title.trim().toLowerCase() === q);
      const matches = exact.length ? exact : found;
      if (!matches.length) throw new Error(`No open task matches “${q}”`);
      if (matches.length > 1) throw new Error(`${matches.length} open tasks match “${q}”. Type more of the title.`);
      t = matches[0];
    }
    await call("complete_task", { id: t.id });
    return `Completed ${t.title}`;
  });
