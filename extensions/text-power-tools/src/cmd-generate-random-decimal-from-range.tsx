import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomDecimalFromRangeCommand } from "./lib/registry/generateNumbers";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={generateRandomDecimalFromRangeCommand} inlineArguments={props.arguments} />;
}
