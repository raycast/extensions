import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { sanitizeTextCommand } from "./lib/registry/sanitize/sanitizeText";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSanitizeText }>) {
  return <DirectOptionListCommand command={sanitizeTextCommand} inlineArguments={props.arguments} />;
}
