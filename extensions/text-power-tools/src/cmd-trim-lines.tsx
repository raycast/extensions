import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { trimLinesCommand } from "./lib/registry/sanitize/trimLines";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdTrimLines }>) {
  return <DirectOptionListCommand command={trimLinesCommand} inlineArguments={props.arguments} />;
}
