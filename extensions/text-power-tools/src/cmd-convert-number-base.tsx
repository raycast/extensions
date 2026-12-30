import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { convertNumberBaseCommand } from "./lib/registry/convert/convertNumberBase";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdConvertNumberBase }>) {
  return <DirectOptionListCommand command={convertNumberBaseCommand} inlineArguments={props.arguments} />;
}
