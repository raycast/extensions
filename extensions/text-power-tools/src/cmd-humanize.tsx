import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { humanizeCommand } from "./lib/registry/convert/humanize";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdHumanize }>) {
  return <DirectOptionListCommand command={humanizeCommand} inlineArguments={props.arguments} />;
}
