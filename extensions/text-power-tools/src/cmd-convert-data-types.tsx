import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertDataTypesCommand } from "./lib/registry/convert/convertDataTypes";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertDataTypes }>) {
  return <DirectOptionListCommand command={convertDataTypesCommand} inlineArguments={props.arguments} />;
}
