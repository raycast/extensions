import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateGuidsCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateGuids }>) {
  return <DirectCommand command={generateGuidsCommand} inlineArguments={props.arguments} />;
}
