import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { describeError } from "./errorMessage";

export async function showFailure(title: string, error: unknown): Promise<void> {
  await showFailureToast(error, { title, message: describeError(error) });
}

export async function showSuccess(title: string, message?: string): Promise<void> {
  await showToast({ style: Toast.Style.Success, title, message });
}
