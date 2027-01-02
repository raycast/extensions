import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { filterLinesExcludeCommand } from "./lib/registry/filter/filterLinesExclude";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdFilterLinesExclude }>) {
  return <DirectCommand command={filterLinesExcludeCommand} inlineArguments={props.arguments} />;
}
