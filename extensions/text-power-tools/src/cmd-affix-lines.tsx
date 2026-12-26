import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { affixLinesCommand } from "./lib/registry/format";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdAffixLines }>) {
  return <DirectCommand command={affixLinesCommand} inlineArguments={props.arguments} />;
}
