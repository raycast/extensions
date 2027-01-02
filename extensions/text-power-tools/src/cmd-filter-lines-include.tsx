import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { filterLinesIncludeCommand } from "./lib/registry/filter/filterLinesInclude";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdFilterLinesInclude }>) {
  return <DirectCommand command={filterLinesIncludeCommand} inlineArguments={props.arguments} />;
}
