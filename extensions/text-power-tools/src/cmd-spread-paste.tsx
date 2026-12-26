import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { spreadPasteCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSpreadPaste }>) {
  return <DirectCommand command={spreadPasteCommand} inlineArguments={props.arguments} />;
}
