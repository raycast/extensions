import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateFakeLocationCommand } from "./lib/registry/generateFake/location";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakeLocation }>) {
  return <DirectOptionListCommand command={generateFakeLocationCommand} inlineArguments={props.arguments} />;
}
