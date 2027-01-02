import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { insertSequenceCommand } from "./lib/registry/generate/insertSequence";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertSequence }>) {
  return <DirectOptionListCommand command={insertSequenceCommand} inlineArguments={props.arguments} />;
}
