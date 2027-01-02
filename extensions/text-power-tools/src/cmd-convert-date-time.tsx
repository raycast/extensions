import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertDateTimeCommand } from "./lib/registry/convert/convertDateTime";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertDateTime }>) {
  return <DirectOptionListCommand command={convertDateTimeCommand} inlineArguments={props.arguments} />;
}
