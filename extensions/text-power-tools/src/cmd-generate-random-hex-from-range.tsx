import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomHexFromRangeCommand } from "./lib/registry/generateNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateRandomHexFromRange }>) {
  return <DirectCommand command={generateRandomHexFromRangeCommand} inlineArguments={props.arguments} />;
}
