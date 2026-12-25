import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomIpsCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={generateRandomIpsCommand} inlineArguments={props.arguments} />;
}
