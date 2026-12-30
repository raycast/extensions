import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { extractPatternsCommand } from "./lib/registry/extract/extractPatterns";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdExtractPatterns }>) {
  return <DirectOptionListCommand command={extractPatternsCommand} inlineArguments={props.arguments} />;
}
