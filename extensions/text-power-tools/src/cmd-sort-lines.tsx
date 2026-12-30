import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { sortLinesCommand } from "./lib/registry/sort/sortLines";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSortLines }>) {
  return <DirectOptionListCommand command={sortLinesCommand} inlineArguments={props.arguments} />;
}
