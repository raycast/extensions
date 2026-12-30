import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { deduplicateLinesCommand } from "./lib/registry/count/deduplicateLines";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdDeduplicateLines }>) {
  return <DirectOptionListCommand command={deduplicateLinesCommand} inlineArguments={props.arguments} />;
}
