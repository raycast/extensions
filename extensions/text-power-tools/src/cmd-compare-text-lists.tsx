import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { compareTextListsCommand } from "./lib/registry/advanced";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCompareTextLists }>) {
  return <DirectOptionListCommand command={compareTextListsCommand} inlineArguments={props.arguments} />;
}
