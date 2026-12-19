import { LaunchProps } from "@raycast/api";
import { AnswerView } from "./shared";

export default function Command(props: LaunchProps<{ arguments: Arguments.Watch }>) {
  return <AnswerView query={{ kind: "watch", arg: props.arguments.region.trim() }} />;
}
