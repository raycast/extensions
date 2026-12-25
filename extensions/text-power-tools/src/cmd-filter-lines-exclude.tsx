import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { filterLinesExcludeCommand } from "./lib/registry/filter";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={filterLinesExcludeCommand} inlineArguments={props.arguments} />;
}
