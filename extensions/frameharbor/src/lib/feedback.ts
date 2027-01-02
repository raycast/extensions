import { showToast, Toast } from "@raycast/api";
import { describeError } from "../cli/errors";

export async function showError(error: unknown): Promise<void> {
  const { title, message } = describeError(error);
  await showToast({ style: Toast.Style.Failure, title, message });
}

/** Shows `title` while `task` runs, then hides it or replaces it with the error. */
export async function withToast<T>(title: string, task: () => Promise<T>): Promise<T | undefined> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    const result = await task();
    await toast.hide();
    return result;
  } catch (error) {
    await showError(error);
    return undefined;
  }
}

export async function showIngestStarted(): Promise<void> {
  await showToast({
    style: Toast.Style.Success,
    title: "Ingest started",
    message: "It keeps running when Raycast closes.",
  });
}
