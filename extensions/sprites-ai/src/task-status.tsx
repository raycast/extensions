import { LaunchProps } from "@raycast/api";
import { useCachedPromise, withAccessToken } from "@raycast/utils";
import { Detail } from "@raycast/api";
import { callTool, sprites } from "./sprites";
import { ResultView } from "./task-form";

function TaskStatus(props: LaunchProps<{ arguments: Arguments.TaskStatus }>) {
  const runId = props.arguments.taskId.trim();
  const { data, isLoading, error } = useCachedPromise((id: string) => callTool("task_status", { runId: id }), [runId]);
  if (error) return <Detail markdown={`# Task ${runId}\n\n${error.message}`} />;
  if (!data) return <Detail isLoading={isLoading} markdown="Checking the task with Sprites..." />;
  return <ResultView result={data} heading={`Task ${runId}`} isLoading={isLoading} />;
}

export default withAccessToken(sprites)(TaskStatus);
