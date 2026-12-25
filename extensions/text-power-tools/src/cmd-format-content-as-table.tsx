import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { formatContentAsTableCommand } from "./lib/registry/format";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={formatContentAsTableCommand} inlineArguments={props.arguments} />;
}
