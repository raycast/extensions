import type { LaunchProps } from "@raycast/api";
import { WorkflowEntry } from "./components/workflow-entry";

export default function Command({
  arguments: args,
}: LaunchProps<{ arguments: Arguments.Translate }>) {
  return <WorkflowEntry mode="translate" language={args?.language} />;
}
