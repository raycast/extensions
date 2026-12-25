import { Color, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { accountCacheKey, ApiFailure, failureHint, statusTone, ZinnClient } from "./api";

export function client(): ZinnClient {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return new ZinnClient({ apiKey: prefs.apiKey, baseUrl: prefs.apiBase });
}

/** The non-secret account id that keys every cached list (a new key never shows the old org's data). */
export function accountKey(): string {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return accountCacheKey(prefs.apiKey, prefs.apiBase);
}

export function toneColor(status: string): Color {
  const tone = statusTone(status);
  if (tone === "green") return Color.Green;
  if (tone === "yellow") return Color.Yellow;
  if (tone === "red") return Color.Red;
  return Color.SecondaryText;
}

/** One sentence a person can act on: the API's message plus what to do about it. */
export function failureText(err: unknown): string {
  return err instanceof ApiFailure
    ? `${err.message}. ${failureHint(err.kind)}`
    : err instanceof Error
      ? err.message
      : String(err);
}

export async function showFailure(title: string, err: unknown): Promise<void> {
  await showFailureToast(err, { title, message: failureText(err) });
}
