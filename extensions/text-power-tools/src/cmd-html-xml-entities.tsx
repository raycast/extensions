import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { htmlXmlEntitiesCommand } from "./lib/registry/encode/htmlXmlEntities";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdHtmlXmlEntities }>) {
  return <DirectOptionListCommand command={htmlXmlEntitiesCommand} inlineArguments={props.arguments} />;
}
