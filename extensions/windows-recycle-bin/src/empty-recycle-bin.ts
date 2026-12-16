import { labels } from "./labels";
import { Alert, confirmAlert, Icon, showHUD, showToast, Toast } from "@raycast/api";
import { emptyRecycleBin } from "./recycle-bin";

export default async function empty() {
  const confirmed = await confirmAlert({
    icon: Icon.Trash,
    title: labels.confirmTitle,
    message: labels.confirmMessage,
    primaryAction: { title: labels.confirm, style: Alert.ActionStyle.Destructive },
    dismissAction: { title: labels.cancel },
  });
  if (confirmed !== true) return;

  const toast = await showToast({ style: Toast.Style.Animated, title: labels.clearing });
  try {
    const status = await emptyRecycleBin();
    await toast.hide();
    await showHUD(status === "cleared" ? labels.cleared : labels.alreadyEmpty);
  } catch {
    toast.style = Toast.Style.Failure;
    toast.title = labels.clearError;
    toast.message = labels.checkBin;
  }
}
