import { LaunchProps } from "@raycast/api";
import { DirectOptionListCommand } from "./components/DirectOptionListCommand";
import { prettifyMinifyCommand } from "./lib/registry/prettify";

export default function Command(props: LaunchProps<{ arguments: Arguments.CmdPrettifyMinify }>) {
  return <DirectOptionListCommand command={prettifyMinifyCommand} inlineArguments={props.arguments} />;
}
