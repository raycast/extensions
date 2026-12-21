import { Alert, confirmAlert, Icon, showHUD, showToast, Toast } from "@raycast/api";
import { emptyRecycleBin } from "./recycle-bin";

export default async function empty() {
  const confirmed = await confirmAlert({
    icon: Icon.Trash,
    title: "Empty Recycle Bin?",
    message: "This will permanently delete your Recycle Bin items on all drives. You can’t undo this action.",
    primaryAction: { title: "Empty Recycle Bin", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Cancel" },
  });
  if (confirmed !== true) return;

  const toast = await showToast({ style: Toast.Style.Animated, title: "Emptying Recycle Bin…" });
  try {
    const status = await emptyRecycleBin();
    await toast.hide();
    await showHUD(status === "cleared" ? "Recycle Bin emptied" : "Recycle Bin is already empty");
  } catch {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Verify That the Recycle Bin Is Empty";
    toast.message = "Open the Recycle Bin to check for remaining items.";
  }
}
