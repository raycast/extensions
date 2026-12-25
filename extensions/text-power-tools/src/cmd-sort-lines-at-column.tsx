import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { sortLinesAtColumnCommand } from "./lib/registry/sort";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={sortLinesAtColumnCommand} inlineArguments={props.arguments} />;
}
