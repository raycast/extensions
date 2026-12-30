import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { sortLinesAtColumnCommand } from "./lib/registry/sort/sortLinesAtColumn";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSortLinesAtColumn }>) {
  return <DirectCommand command={sortLinesAtColumnCommand} inlineArguments={props.arguments} />;
}
