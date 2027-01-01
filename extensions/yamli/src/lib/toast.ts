import { showFailureToast } from "@raycast/utils";

export async function showFailure(title: string, error: unknown): Promise<void> {
  await showFailureToast(error, { title });
}
