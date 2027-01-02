import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { jsonTransformCommand } from "./lib/registry/convert/jsonTransform";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJsonTransform }>) {
  return <DirectOptionListCommand command={jsonTransformCommand} inlineArguments={props.arguments} />;
}
