import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { countOccurrencesCommand } from "./lib/registry/filter";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdCountOccurrences }>) {
  return <DirectCommand command={countOccurrencesCommand} inlineArguments={props.arguments} />;
}
