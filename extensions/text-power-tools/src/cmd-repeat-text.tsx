import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { repeatTextCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdRepeatText }>) {
  return <DirectCommand command={repeatTextCommand} inlineArguments={props.arguments} />;
}
