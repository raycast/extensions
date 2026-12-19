import type { LaunchProps } from "@raycast/api";
import { WorkflowEntry } from "./components/workflow-entry";

export default function Command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.Chat }>) {
  return <WorkflowEntry mode="chat" query={args?.query} />;
}
