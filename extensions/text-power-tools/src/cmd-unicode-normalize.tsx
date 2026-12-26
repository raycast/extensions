import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { unicodeNormalizeCommand } from "./lib/registry/case";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUnicodeNormalize }>) {
  return <DirectCommand command={unicodeNormalizeCommand} inlineArguments={props.arguments} />;
}
