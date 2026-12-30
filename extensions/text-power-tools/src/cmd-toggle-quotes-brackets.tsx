import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { toggleQuotesBracketsCommand } from "./lib/registry/format/toggleQuotesBrackets";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdToggleQuotesBrackets }>) {
  return <DirectOptionListCommand command={toggleQuotesBracketsCommand} inlineArguments={props.arguments} />;
}
