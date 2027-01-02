import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { applyTemplateCommand } from "./lib/registry/advanced";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdApplyTemplate }>) {
  return <DirectCommand command={applyTemplateCommand} inlineArguments={props.arguments} />;
}
