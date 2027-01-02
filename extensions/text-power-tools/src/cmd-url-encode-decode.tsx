import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { urlEncodeDecodeCommand } from "./lib/registry/encode/urlEncodeDecode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUrlEncodeDecode }>) {
  return <DirectOptionListCommand command={urlEncodeDecodeCommand} inlineArguments={props.arguments} />;
}
