import { Clipboard, showToast, Toast } from "@raycast/api";

export async function copySheet(load: () => Promise<string>) {
  let content: string;
  try {
    content = await load();
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Could Not Load Sheet" });
    return;
  }
  try {
    await Clipboard.copy(content);
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Could Not Copy Sheet" });
    return;
  }
  await showToast({ style: Toast.Style.Success, title: "Copied", message: "Full sheet copied" });
}
