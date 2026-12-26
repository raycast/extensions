import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { trimLinesCommand } from "./lib/registry/format";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdTrimLines }>) {
  return <DirectCommand command={trimLinesCommand} inlineArguments={props.arguments} />;
}
