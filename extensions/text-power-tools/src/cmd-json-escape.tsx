import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { jsonEscapeCommand } from "./lib/registry/encode/jsonEscape";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJsonEscape }>) {
  return <DirectOptionListCommand command={jsonEscapeCommand} inlineArguments={props.arguments} />;
}
