import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertLineEndingsCommand } from "./lib/registry/convert/convertLineEndings";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertLineEndings }>) {
  return <DirectOptionListCommand command={convertLineEndingsCommand} inlineArguments={props.arguments} />;
}
