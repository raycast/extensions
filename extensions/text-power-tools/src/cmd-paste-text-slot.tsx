import { LaunchProps } from "@raycast/api";
import { TextSlotsDirectCommand } from "./components/TextSlotsView";
import { pasteTextSlotCommand } from "./lib/registry/slots/pasteTextSlot";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdPasteTextSlot }>) {
  return <TextSlotsDirectCommand command={pasteTextSlotCommand} inlineArguments={props.arguments} />;
}
