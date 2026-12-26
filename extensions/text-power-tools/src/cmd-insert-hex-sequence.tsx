import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { insertHexSequenceCommand } from "./lib/registry/generateNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertHexSequence }>) {
  return <DirectCommand command={insertHexSequenceCommand} inlineArguments={props.arguments} />;
}
