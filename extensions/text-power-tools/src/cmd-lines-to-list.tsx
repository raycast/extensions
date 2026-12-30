import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { linesToListCommand } from "./lib/registry/format/linesToList";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdLinesToList }>) {
  return <DirectOptionListCommand command={linesToListCommand} inlineArguments={props.arguments} />;
}
