import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { generateIdsCommand } from "./lib/registry/generate/generateIds";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdGenerateIds }>) {
  return <DirectOptionListCommand command={generateIdsCommand} inlineArguments={props.arguments} />;
}
