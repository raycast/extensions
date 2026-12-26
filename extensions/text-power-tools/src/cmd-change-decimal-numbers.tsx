import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { changeDecimalNumbersCommand } from "./lib/registry/numbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdChangeDecimalNumbers }>) {
  return <DirectCommand command={changeDecimalNumbersCommand} inlineArguments={props.arguments} />;
}
