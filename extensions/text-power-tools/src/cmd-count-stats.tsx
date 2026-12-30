import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { countStatsCommand } from "./lib/registry/count/countStats";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCountStats }>) {
  return <DirectOptionListCommand command={countStatsCommand} inlineArguments={props.arguments} />;
}
