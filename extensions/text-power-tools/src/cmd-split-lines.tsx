import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { splitLinesCommand } from "./lib/registry/joinSplit/splitLines";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSplitLines }>) {
  return <DirectCommand command={splitLinesCommand} inlineArguments={props.arguments} />;
}
