import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateFakeDateTimeCommand } from "./lib/registry/generateFake/dateTime";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakeDateTime }>) {
  return <DirectOptionListCommand command={generateFakeDateTimeCommand} inlineArguments={props.arguments} />;
}
