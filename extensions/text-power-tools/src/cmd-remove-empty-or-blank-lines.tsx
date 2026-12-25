import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { removeEmptyOrBlankLinesCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={removeEmptyOrBlankLinesCommand} inlineArguments={props.arguments} />;
}
