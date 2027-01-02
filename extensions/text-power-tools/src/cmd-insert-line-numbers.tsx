import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { insertLineNumbersCommand } from "./lib/registry/generate/insertLineNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdInsertLineNumbers }>) {
  return <DirectCommand command={insertLineNumbersCommand} inlineArguments={props.arguments} />;
}
