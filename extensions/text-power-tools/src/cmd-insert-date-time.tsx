import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { insertDateTimeCommand } from "./lib/registry/generate/insertDateTime";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertDateTime }>) {
  return <DirectOptionListCommand command={insertDateTimeCommand} inlineArguments={props.arguments} />;
}
