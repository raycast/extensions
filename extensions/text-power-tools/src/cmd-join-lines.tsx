import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { joinLinesCommand } from "./lib/registry/joinSplit/joinLines";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJoinLines }>) {
  return <DirectCommand command={joinLinesCommand} inlineArguments={props.arguments} />;
}
