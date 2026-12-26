import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { insertSequenceCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertSequence }>) {
  return <DirectCommand command={insertSequenceCommand} inlineArguments={props.arguments} />;
}
