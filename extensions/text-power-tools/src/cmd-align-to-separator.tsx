import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { alignToSeparatorCommand } from "./lib/registry/format/alignToSeparator";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdAlignToSeparator }>) {
  return <DirectCommand command={alignToSeparatorCommand} inlineArguments={props.arguments} />;
}
