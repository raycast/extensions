import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomFromListCommand } from "./lib/registry/generate/generateRandomFromList";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateRandomFromList }>) {
  return <DirectCommand command={generateRandomFromListCommand} inlineArguments={props.arguments} />;
}
