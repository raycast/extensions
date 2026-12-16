import { withAccessToken } from "@raycast/utils";
import { fetchTaskLists } from "../api";
import { oauthService } from "../oauth";

async function getTaskLists() {
  const taskLists = await fetchTaskLists();

  return taskLists.map((taskList) => ({
    id: taskList.id,
    isDefault: taskList.isDefault,
    name: taskList.name,
  }));
}

export default withAccessToken(oauthService)(getTaskLists);
