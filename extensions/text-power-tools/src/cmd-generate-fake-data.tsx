import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateFakeDataCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakeData }>) {
  return <DirectCommand command={generateFakeDataCommand} inlineArguments={props.arguments} />;
}
