import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { removeEmptyOrBlankLinesCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdRemoveEmptyOrBlankLines }>) {
  return <DirectCommand command={removeEmptyOrBlankLinesCommand} inlineArguments={props.arguments} />;
}
