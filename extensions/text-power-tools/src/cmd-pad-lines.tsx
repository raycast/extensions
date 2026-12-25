import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { padLinesCommand } from "./lib/registry/format";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={padLinesCommand} inlineArguments={props.arguments} />;
}
