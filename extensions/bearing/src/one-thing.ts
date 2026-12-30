import { LaunchProps } from "@raycast/api";
import { call, run } from "./bearing";

export default (props: LaunchProps<{ arguments: Arguments.OneThing }>) =>
  run("Couldn't set your one thing", async () => {
    await call("set_one_thing", { title: props.arguments.title });
    return `Today's one thing: ${props.arguments.title}`;
  });
