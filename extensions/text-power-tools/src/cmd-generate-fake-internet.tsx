import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateFakeInternetCommand } from "./lib/registry/generateFake/internet";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateFakeInternet }>) {
  return <DirectOptionListCommand command={generateFakeInternetCommand} inlineArguments={props.arguments} />;
}
