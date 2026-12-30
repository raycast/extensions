import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { multiFindReplaceCommand } from "./lib/registry/advanced";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdMultiFindReplace }>) {
  return <DirectCommand command={multiFindReplaceCommand} inlineArguments={props.arguments} />;
}
