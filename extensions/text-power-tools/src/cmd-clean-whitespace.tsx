import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { cleanWhitespaceCommand } from "./lib/registry/sanitize/cleanWhitespace";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCleanWhitespace }>) {
  return <DirectOptionListCommand command={cleanWhitespaceCommand} inlineArguments={props.arguments} />;
}
