import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { convertHexToDecimalCommand } from "./lib/registry/numbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertHexToDecimal }>) {
  return <DirectCommand command={convertHexToDecimalCommand} inlineArguments={props.arguments} />;
}
