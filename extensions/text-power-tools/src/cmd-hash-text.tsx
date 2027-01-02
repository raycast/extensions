import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { hashTextCommand } from "./lib/registry/encode/hashText";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdHashText }>) {
  return <DirectOptionListCommand command={hashTextCommand} inlineArguments={props.arguments} />;
}
