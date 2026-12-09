import type { LaunchProps } from "@raycast/api";
import { WorkflowEntry } from "./components/workflow-entry";

export default function Command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.AskSelected }>) {
  return <WorkflowEntry mode="ask-selected" query={args?.query} />;
}
