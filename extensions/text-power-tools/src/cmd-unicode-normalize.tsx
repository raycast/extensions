import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { unicodeNormalizeCommand } from "./lib/registry/sanitize/unicodeNormalize";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUnicodeNormalize }>) {
  return <DirectOptionListCommand command={unicodeNormalizeCommand} inlineArguments={props.arguments} />;
}
