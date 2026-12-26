import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { jsonEscapeCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJsonEscape }>) {
  return <DirectCommand command={jsonEscapeCommand} inlineArguments={props.arguments} />;
}
