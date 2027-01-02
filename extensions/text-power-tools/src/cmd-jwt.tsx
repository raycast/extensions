import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { jwtCommand } from "./lib/registry/encode/jwt";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdJwt }>) {
  return <DirectOptionListCommand command={jwtCommand} inlineArguments={props.arguments} />;
}
