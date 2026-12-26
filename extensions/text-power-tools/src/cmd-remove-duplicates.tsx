import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { removeDuplicatesCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdRemoveDuplicates }>) {
  return <DirectCommand command={removeDuplicatesCommand} inlineArguments={props.arguments} />;
}
