import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { sortJsonKeysCommand } from "./lib/registry/sort/sortJsonKeys";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdSortJsonKeys }>) {
  return <DirectOptionListCommand command={sortJsonKeysCommand} inlineArguments={props.arguments} />;
}
