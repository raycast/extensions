import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertIndentationCommand } from "./lib/registry/convert/convertIndentation";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertIndentation }>) {
  return <DirectOptionListCommand command={convertIndentationCommand} inlineArguments={props.arguments} />;
}
