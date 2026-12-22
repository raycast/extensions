import { LaunchProps } from "@raycast/api";
import { day, read, run, Task } from "./bearing";

export default (props: LaunchProps<{ arguments: Arguments.AddTask }>) =>
  run("Couldn't add the task", async () => {
    const t = await read<Task>("add_task", { title: props.arguments.text, typed: true });
    const due = t.due && day(t.due).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    return ["Added " + t.title, t.area, due].filter(Boolean).join(" · ");
  });
