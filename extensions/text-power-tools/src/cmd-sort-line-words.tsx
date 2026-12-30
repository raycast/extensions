import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { sortLineWordsCommand } from "./lib/registry/sort/sortLineWords";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSortLineWords }>) {
  return <DirectCommand command={sortLineWordsCommand} inlineArguments={props.arguments} />;
}
