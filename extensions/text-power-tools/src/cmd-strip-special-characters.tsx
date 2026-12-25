import { LaunchProps } from "@raycast/api";
import { DirectCommand } from "./components/DirectCommand";
import { stripSpecialCharactersCommand } from "./lib/registry/remove";

export default function Command(props: LaunchProps<{ arguments: Record<string, string> }>) {
  return <DirectCommand command={stripSpecialCharactersCommand} inlineArguments={props.arguments} />;
}
