import { Clipboard, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function copySheet(load: () => Promise<string>) {
  let content: string;
  try {
    content = await load();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Load Sheet" });
    return;
  }
  try {
    await Clipboard.copy(content);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Copy Sheet" });
    return;
  }
  await showToast({ style: Toast.Style.Success, title: "Copied", message: "Full sheet copied" });
}
