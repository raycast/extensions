import { showFailureToast } from "@raycast/utils";
import { AuthError } from "./api";
import { clearSession } from "./session";

/** Shows an error without leaking request data. An expired login is cleared so the next action asks to log in. */
export async function showError(title: string, error: unknown): Promise<void> {
  if (error instanceof AuthError) await clearSession();
  await showFailureToast(error, { title });
}
