import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { keepDuplicateOrUniqueLinesCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdKeepDuplicateOrUniqueLines }>) {
  return <DirectCommand command={keepDuplicateOrUniqueLinesCommand} inlineArguments={props.arguments} />;
}
