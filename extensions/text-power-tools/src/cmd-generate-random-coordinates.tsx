import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomCoordinatesCommand } from "./lib/registry/generateCoordinates";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateRandomCoordinates }>) {
  return <DirectCommand command={generateRandomCoordinatesCommand} inlineArguments={props.arguments} />;
}
