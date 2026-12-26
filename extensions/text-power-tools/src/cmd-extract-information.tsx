import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { extractInformationCommand } from "./lib/registry/filter";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdExtractInformation }>) {
  return <DirectCommand command={extractInformationCommand} inlineArguments={props.arguments} />;
}
