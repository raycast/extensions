import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { changeCaseCommand } from "./lib/registry/case/changeCase";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdChangeCase }>) {
  return <DirectOptionListCommand command={changeCaseCommand} inlineArguments={props.arguments} />;
}
