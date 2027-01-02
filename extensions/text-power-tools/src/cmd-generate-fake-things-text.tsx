import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateFakeThingsTextCommand } from "./lib/registry/generateFake/thingsText";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakeThingsText }>) {
  return <DirectOptionListCommand command={generateFakeThingsTextCommand} inlineArguments={props.arguments} />;
}
