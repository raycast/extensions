import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { adjustNumbersCommand } from "./lib/registry/convert/adjustNumbers";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdAdjustNumbers }>) {
  return <DirectCommand command={adjustNumbersCommand} inlineArguments={props.arguments} />;
}
