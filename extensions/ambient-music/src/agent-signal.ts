import { LaunchProps } from "@raycast/api";
import { isAgentEvent, signal } from "./lib";

export default async function Command(props: LaunchProps<{ arguments: Arguments.AgentSignal }>) {
  const event = props.arguments.event;
  signal(isAgentEvent(event) ? event : "done");
}
