import { showFailureToast } from "@raycast/utils";
import { LocalStorage } from "@raycast/api";
import { createSessionStore } from "./session-store";
import { DriveError, webAccount } from "./drive";

export const sessionStore = createSessionStore({
  get: (key) => LocalStorage.getItem<string>(key),
  set: (key, value) => LocalStorage.setItem(key, value),
  remove: (key) => LocalStorage.removeItem(key),
});

export async function webSession(expectedUID?: string) {
  const session = await sessionStore.get();
  if (session?.method !== "cookie") {
    throw new DriveError("Open Browse 115, press ⌘K, and choose Sign in with QR Code.");
  }
  if (expectedUID && webAccount(session) !== expectedUID)
    throw new DriveError("Your 115 account changed. Reopen Add Cloud Download.");
  return session;
}

export function displayError(error: unknown) {
  return error instanceof DriveError ? error.message : "Something went wrong. Try again.";
}

export async function reportFailure(error: unknown) {
  // Raw exceptions can contain credentials, signed URLs, or private file paths.
  await showFailureToast(new Error(displayError(error)), { title: "115 Drive Request Failed" });
}
