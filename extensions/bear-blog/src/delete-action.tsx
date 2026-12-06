import {
  Action,
  Alert,
  confirmAlert,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";

export function DeleteAction({
  kind,
  name,
  remove,
  onDeleted,
}: {
  kind: "Image" | "Post" | "Page";
  name: string;
  remove: () => Promise<void>;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function deleteItem() {
    if (busy) return;
    setBusy(true);
    try {
      if (
        !(await confirmAlert({
          title: `Permanently Delete ${kind}?`,
          message:
            `“${name}” will be deleted from Bear Blog.` +
            (kind === "Image"
              ? " Posts that use this image will lose it."
              : ""),
          primaryAction: {
            title: `Delete ${kind}`,
            style: Alert.ActionStyle.Destructive,
          },
        }))
      )
        return;
      await remove();
      await showToast({ style: Toast.Style.Success, title: kind + " Deleted" });
      onDeleted();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Delete " + kind });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Action
      title={`Delete ${kind}…`}
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={deleteItem}
    />
  );
}
