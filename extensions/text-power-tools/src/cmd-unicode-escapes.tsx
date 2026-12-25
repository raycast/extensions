import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { unicodeEscapesCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={unicodeEscapesCommand} inlineArguments={props.arguments} />;
}
