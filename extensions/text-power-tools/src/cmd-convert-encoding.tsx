import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertEncodingCommand } from "./lib/registry/convert/convertEncoding";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertEncoding }>) {
  return <DirectOptionListCommand command={convertEncodingCommand} inlineArguments={props.arguments} />;
}
