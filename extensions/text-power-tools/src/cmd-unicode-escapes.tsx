import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { unicodeEscapesCommand } from "./lib/registry/encode/unicodeEscapes";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdUnicodeEscapes }>) {
  return <DirectOptionListCommand command={unicodeEscapesCommand} inlineArguments={props.arguments} />;
}
