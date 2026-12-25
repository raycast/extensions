import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { jsonEscapeCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={jsonEscapeCommand} inlineArguments={props.arguments} />;
}
