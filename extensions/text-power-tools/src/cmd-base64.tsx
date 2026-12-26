import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { base64Command } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdBase64 }>) {
  return <DirectCommand command={base64Command} inlineArguments={props.arguments} />;
}
