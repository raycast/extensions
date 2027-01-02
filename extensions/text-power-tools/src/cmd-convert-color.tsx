import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertColorCommand } from "./lib/registry/convert/convertColor";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertColor }>) {
  return <DirectOptionListCommand command={convertColorCommand} inlineArguments={props.arguments} />;
}
