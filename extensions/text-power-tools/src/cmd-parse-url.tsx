import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { parseUrlCommand } from "./lib/registry/encode/parseUrl";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdParseUrl }>) {
  return <DirectOptionListCommand command={parseUrlCommand} inlineArguments={props.arguments} />;
}
