import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { csvColumnsCommand } from "./lib/registry/format/csvColumns";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCsvColumns }>) {
  return <DirectCommand command={csvColumnsCommand} inlineArguments={props.arguments} />;
}
