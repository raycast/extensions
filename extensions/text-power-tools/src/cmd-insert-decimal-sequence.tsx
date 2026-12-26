import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { insertDecimalSequenceCommand } from "./lib/registry/generateNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertDecimalSequence }>) {
  return <DirectCommand command={insertDecimalSequenceCommand} inlineArguments={props.arguments} />;
}
