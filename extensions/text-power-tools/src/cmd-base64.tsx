import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { base64Command } from "./lib/registry/encode/base64";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdBase64 }>) {
  return <DirectOptionListCommand command={base64Command} inlineArguments={props.arguments} />;
}
