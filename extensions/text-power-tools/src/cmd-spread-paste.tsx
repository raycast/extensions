import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { spreadPasteCommand } from "./lib/registry/slots/spreadPaste";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSpreadPaste }>) {
  return <DirectOptionListCommand command={spreadPasteCommand} inlineArguments={props.arguments} />;
}
