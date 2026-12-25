import { LaunchProps } from "@raycast/api";
import { EventWorkflow } from "./components/EventWorkflow";

export default function Command(props: LaunchProps<{ arguments: Arguments.CreateEvent }>) {
  return <EventWorkflow initialPrompt={props.arguments.input} />;
}
