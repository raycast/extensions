import { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { oauthService } from "./oauth";
import TaskForm from "./task-form";

function CreateTask(props: LaunchProps<{ arguments: Arguments.CreateTask }>) {
  return <TaskForm initialName={props.arguments.title} />;
}

export default withAccessToken(oauthService)(CreateTask);
