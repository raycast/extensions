import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { escapeQuotesCommand } from "./lib/registry/encode/escapeQuotes";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdEscapeQuotes }>) {
  return <DirectOptionListCommand command={escapeQuotesCommand} inlineArguments={props.arguments} />;
}
