import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { commaizeNumbersCommand } from "./lib/registry/format/commaizeNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCommaizeNumbers }>) {
  return <DirectOptionListCommand command={commaizeNumbersCommand} inlineArguments={props.arguments} />;
}
