import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { jsonYamlCommand } from "./lib/registry/jsonYaml";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJsonYaml }>) {
  return <DirectOptionListCommand command={jsonYamlCommand} inlineArguments={props.arguments} />;
}
