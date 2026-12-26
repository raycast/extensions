import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { insertDateTimeCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertDateTime }>) {
  return <DirectCommand command={insertDateTimeCommand} inlineArguments={props.arguments} />;
}
