import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { htmlEntitiesCommand } from "./lib/registry/encode";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdHtmlEntities }>) {
  return <DirectCommand command={htmlEntitiesCommand} inlineArguments={props.arguments} />;
}
