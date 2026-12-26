import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { convertDecimalToHexCommand } from "./lib/registry/numbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertDecimalToHex }>) {
  return <DirectCommand command={convertDecimalToHexCommand} inlineArguments={props.arguments} />;
}
