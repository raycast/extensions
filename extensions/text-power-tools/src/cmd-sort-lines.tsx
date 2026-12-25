import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { sortLinesCommand } from "./lib/registry/sort";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={sortLinesCommand} inlineArguments={props.arguments} />;
}
