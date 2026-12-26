import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { changeHexNumbersCommand } from "./lib/registry/numbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdChangeHexNumbers }>) {
  return <DirectCommand command={changeHexNumbersCommand} inlineArguments={props.arguments} />;
}
