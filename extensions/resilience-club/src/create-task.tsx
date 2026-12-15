import { Icon, LaunchProps, List, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast, withAccessToken } from "@raycast/utils";
import { useEffect, useState } from "react";
import { createTask, fetchTaskLists } from "./api";
import { withEmoji } from "./emojis";
import { refreshMenuBar } from "./menu-bar-refresh";
import { oauthService } from "./oauth";
import TaskForm from "./task-form";
import { getPreferredTaskList, rememberTaskList } from "./task-lists";

function CreateTask(props: LaunchProps<{ draftValues: TaskFormValues }>) {
  const title = (props.fallbackText ?? "").trim();
  const [isFormShown, setIsFormShown] = useState(!title);

  async function createFromFallbackText() {
    try {
      const taskList = getPreferredTaskList(await fetchTaskLists());

      if (!taskList) {
        await showToast({ message: "Pick one below.", style: Toast.Style.Failure, title: "No task list found" });

        setIsFormShown(true);

        return;
      }

      await createTask({ name: title, taskListId: taskList.id });

      rememberTaskList(taskList.id);

      await refreshMenuBar();
      await showHUD(`Task created in ${withEmoji(taskList)}`);
      await popToRoot();
    } catch (error) {
      await showFailureToast(error, { title: "Could not create the task" });

      setIsFormShown(true);
    }
  }

  useEffect(() => {
    if (title) {
      createFromFallbackText();
    }
  }, []);

  if (isFormShown) {
    return <TaskForm draftValues={props.draftValues} enableDrafts initialName={title} />;
  }

  return (
    <List isLoading>
      <List.EmptyView description={title} icon={Icon.Plus} title="Creating task" />
    </List>
  );
}

export default withAccessToken(oauthService)(CreateTask);
