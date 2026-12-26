import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { commaizeNumbersCommand } from "./lib/registry/numbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCommaizeNumbers }>) {
  return <DirectCommand command={commaizeNumbersCommand} inlineArguments={props.arguments} />;
}
