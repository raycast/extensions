import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { markdownToolsCommand } from "./lib/registry/convert/markdownTools";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdMarkdownTools }>) {
  return <DirectOptionListCommand command={markdownToolsCommand} inlineArguments={props.arguments} />;
}
