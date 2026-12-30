import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { formatContentAsTableCommand } from "./lib/registry/format/formatContentAsTable";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdFormatContentAsTable }>) {
  return <DirectCommand command={formatContentAsTableCommand} inlineArguments={props.arguments} />;
}
