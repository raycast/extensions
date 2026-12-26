import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { unicodeEscapesCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUnicodeEscapes }>) {
  return <DirectCommand command={unicodeEscapesCommand} inlineArguments={props.arguments} />;
}
