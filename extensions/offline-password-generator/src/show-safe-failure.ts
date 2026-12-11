import { showFailureToast } from "@raycast/utils";

export async function showSafeFailure(title: string): Promise<void> {
  await showFailureToast(new Error(title), { title, message: title });
}
