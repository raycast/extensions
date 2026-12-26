import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateRandomIpsCommand } from "./lib/registry/generate";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateRandomIps }>) {
  return <DirectCommand command={generateRandomIpsCommand} inlineArguments={props.arguments} />;
}
