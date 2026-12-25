import { LaunchProps } from "@raycast/api";
import { CommandBrowser } from "./components/CommandBrowser";

interface IndexLaunchContext {
  initialInput?: string;
}

export default function Command(props: LaunchProps<{ launchContext?: IndexLaunchContext }>) {
  return (
    <CommandBrowser navigationTitle="Text Power Tools (All 59)" initialInput={props.launchContext?.initialInput} />
  );
}
