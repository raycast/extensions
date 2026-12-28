import { LaunchProps } from "@raycast/api";
import { call, run } from "./bearing";

export default (props: LaunchProps<{ arguments: Arguments.StartFocus }>) =>
  run("Couldn't start focus", () => call("start_focus", { title: props.arguments.title ?? "" }), true);
