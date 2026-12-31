import { showToast, Toast } from "@raycast/api";
import { describeError } from "./errorMessage";

export async function showFailure(title: string, error: unknown): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message: describeError(error) });
}

export async function showSuccess(title: string, message?: string): Promise<void> {
  await showToast({ style: Toast.Style.Success, title, message });
}
