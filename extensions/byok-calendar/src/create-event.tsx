import { LaunchProps } from "@raycast/api";
import { EventWorkflow } from "./components/EventWorkflow";

interface CreateEventArguments {
  input?: string;
}

export default function Command(props: LaunchProps<{ arguments: CreateEventArguments }>) {
  return <EventWorkflow initialPrompt={props.arguments.input} />;
}
