import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { keepRandomLinesCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdKeepRandomLines }>) {
  return <DirectCommand command={keepRandomLinesCommand} inlineArguments={props.arguments} />;
}
