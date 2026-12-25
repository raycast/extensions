import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { separateWordsCommand } from "./lib/registry/case";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={separateWordsCommand} inlineArguments={props.arguments} />;
}
