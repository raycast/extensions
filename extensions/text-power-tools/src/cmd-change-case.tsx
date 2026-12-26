import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { changeCaseCommand } from "./lib/registry/case";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdChangeCase }>) {
  return <DirectCommand command={changeCaseCommand} inlineArguments={props.arguments} />;
}
