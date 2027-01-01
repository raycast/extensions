import { showToast, Toast } from "@raycast/api";
import { capitalize } from "./format";

export async function refreshWithToast(subject: string, refresh: () => Promise<(Error | undefined)[]>) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Refreshing ${subject}...` });
  const error = (await refresh()).find(Boolean);
  toast.style = error ? Toast.Style.Failure : Toast.Style.Success;
  toast.title = error ? `Couldn't refresh ${subject}` : `${capitalize(subject)} refreshed`;
  toast.message = error?.message;
}

export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
