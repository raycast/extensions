import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { spreadPasteCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={spreadPasteCommand} inlineArguments={props.arguments} />;
}
