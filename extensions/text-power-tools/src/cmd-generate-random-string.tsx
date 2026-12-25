import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomStringCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={generateRandomStringCommand} inlineArguments={props.arguments} />;
}
