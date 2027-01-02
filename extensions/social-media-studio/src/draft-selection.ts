import { getSelectedText, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { APP_URL, createDraft } from "./api";

export default async function Command() {
  let text: string;
  try {
    text = (await getSelectedText()).trim();
  } catch {
    text = "";
  }
  if (!text) {
    await showToast({ style: Toast.Style.Failure, title: "Select some text first" });
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving draft" });
  try {
    const draft = await createDraft({ text });
    toast.style = Toast.Style.Success;
    toast.title = "Draft saved";
    toast.primaryAction = {
      title: "Open Draft",
      onAction: () => open(`${APP_URL}/create-post?draftId=${encodeURIComponent(draft.id)}`),
    };
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not save the draft" });
  }
}
