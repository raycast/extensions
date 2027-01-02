import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { parseLogsCommand } from "./lib/registry/extract/parseLogs";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdParseLogs }>) {
  return <DirectOptionListCommand command={parseLogsCommand} inlineArguments={props.arguments} />;
}
