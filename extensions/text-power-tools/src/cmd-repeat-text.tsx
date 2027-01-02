import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { repeatTextCommand } from "./lib/registry/case/repeatText";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdRepeatText }>) {
  return <DirectCommand command={repeatTextCommand} inlineArguments={props.arguments} />;
}
