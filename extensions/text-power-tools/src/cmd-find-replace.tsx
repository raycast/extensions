import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { findReplaceCommand } from "./lib/registry/sanitize/findReplace";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdFindReplace }>) {
  return <DirectCommand command={findReplaceCommand} inlineArguments={props.arguments} />;
}
