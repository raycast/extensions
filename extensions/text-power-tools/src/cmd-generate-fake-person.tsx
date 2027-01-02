import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateFakePersonCommand } from "./lib/registry/generateFake/person";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakePerson }>) {
  return <DirectOptionListCommand command={generateFakePersonCommand} inlineArguments={props.arguments} />;
}
