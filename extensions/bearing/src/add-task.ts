import { LaunchProps } from "@raycast/api";
import { dueAt, read, run, Task } from "./bearing";
import { addParsed } from "./parse";

export default (props: LaunchProps<{ arguments: Arguments.AddTask }>) =>
  run("Couldn't add the task", async () => {
    const t = await read<Task>("add_task", await addParsed(props.arguments.text));
    const due =
      t.due &&
      dueAt({ due: t.due, time: t.time }).toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...(t.time && { hour: "numeric", minute: "2-digit" }),
      });
    return ["Added " + t.title, t.area, due].filter(Boolean).join(" · ");
  });
