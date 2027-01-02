import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateRandomStringCommand } from "./lib/registry/generate/generateRandomString";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateRandomString }>) {
  return <DirectOptionListCommand command={generateRandomStringCommand} inlineArguments={props.arguments} />;
}
