import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { inspectTextCommand } from "./lib/registry/count/inspectText";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInspectText }>) {
  return <DirectOptionListCommand command={inspectTextCommand} inlineArguments={props.arguments} />;
}
