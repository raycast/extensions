import { Color, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { ApiFailure, failureHint, statusTone, ZinnClient } from "./api";

interface Preferences {
  apiKey: string;
  apiBase?: string;
}

export function client(): ZinnClient {
  const prefs = getPreferenceValues<Preferences>();
  return new ZinnClient({ apiKey: prefs.apiKey, baseUrl: prefs.apiBase });
}

export function toneColor(status: string): Color {
  const tone = statusTone(status);
  if (tone === "green") return Color.Green;
  if (tone === "yellow") return Color.Yellow;
  if (tone === "red") return Color.Red;
  return Color.SecondaryText;
}

export async function showFailure(title: string, err: unknown): Promise<void> {
  const message =
    err instanceof ApiFailure
      ? `${err.message}. ${failureHint(err.kind)}`
      : err instanceof Error
        ? err.message
        : String(err);
  await showToast({ style: Toast.Style.Failure, title, message });
}
