import { LaunchProps } from "@raycast/api";
import { CommandBrowser } from "./components/CommandBrowser";

interface IndexLaunchContext {
  initialInput?: string;
}

export default function Command(props: LaunchProps<{ launchContext?: IndexLaunchContext }>) {
  return <CommandBrowser initialInput={props.launchContext?.initialInput} />;
}
