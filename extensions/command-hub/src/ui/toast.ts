import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function showError(title: string, error: unknown): Promise<void> {
  await showFailureToast(error, { title });
}

export async function showSuccess(title: string, message?: string): Promise<void> {
  await showToast({
    style: Toast.Style.Success,
    title,
    message,
  });
}
