import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { generateLoremIpsumCommand } from "./lib/registry/generateLorem";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateLoremIpsum }>) {
  return <DirectCommand command={generateLoremIpsumCommand} inlineArguments={props.arguments} />;
}
