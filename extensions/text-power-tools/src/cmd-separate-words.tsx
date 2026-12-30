import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { separateWordsCommand } from "./lib/registry/case/separateWords";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSeparateWords }>) {
  return <DirectOptionListCommand command={separateWordsCommand} inlineArguments={props.arguments} />;
}
