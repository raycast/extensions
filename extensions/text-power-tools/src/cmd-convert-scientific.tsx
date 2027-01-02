import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { convertScientificCommand } from "./lib/registry/convert/convertScientific";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertScientific }>) {
  return <DirectCommand command={convertScientificCommand} inlineArguments={props.arguments} />;
}
