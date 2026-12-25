import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { splitLinesCommand } from "./lib/registry/format";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={splitLinesCommand} inlineArguments={props.arguments} />;
}
