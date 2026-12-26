import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { setTextSlotCommand } from "./lib/registry/slots";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSetTextSlot }>) {
  return <DirectCommand command={setTextSlotCommand} inlineArguments={props.arguments} />;
}
