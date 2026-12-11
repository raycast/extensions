import { Alert, confirmAlert } from "@raycast/api";

// Every delete asks first: none of them can be undone.
export function confirmDelete(title: string, message: string, action = "Remove"): Promise<boolean> {
  return confirmAlert({ title, message, primaryAction: { title: action, style: Alert.ActionStyle.Destructive } });
}
