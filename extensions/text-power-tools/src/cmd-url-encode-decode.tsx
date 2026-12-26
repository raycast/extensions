import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { urlEncodeDecodeCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUrlEncodeDecode }>) {
  return <DirectCommand command={urlEncodeDecodeCommand} inlineArguments={props.arguments} />;
}
