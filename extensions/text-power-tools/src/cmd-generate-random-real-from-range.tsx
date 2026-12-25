import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomRealFromRangeCommand } from "./lib/registry/generateNumbers";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={generateRandomRealFromRangeCommand} inlineArguments={props.arguments} />;
}
