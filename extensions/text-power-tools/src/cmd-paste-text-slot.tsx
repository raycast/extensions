import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { pasteTextSlotCommand } from "./lib/registry/slots";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdPasteTextSlot }>) {
  return <DirectCommand command={pasteTextSlotCommand} inlineArguments={props.arguments} />;
}
