import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { relativeTimeCommand } from "./lib/registry/convert/relativeTime";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdRelativeTime }>) {
  return <DirectOptionListCommand command={relativeTimeCommand} inlineArguments={props.arguments} />;
}
