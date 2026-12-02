import { closeMainWindow, getPreferenceValues, open, showHUD } from "@raycast/api";

type Action = "leave" | "library" | "search" | "done" | "later" | "show";

/** Where people without the app get it; the ref shows which sales came from Raycast. */
export const GET_CUEWAKE_URL = "https://cuewake.app/?ref=raycast";

/** "cuewake-sandbox" for the Sandbox app, "cuewake" for the released app. */
export function cuewakeScheme(): string {
  return getPreferenceValues<{ app: string }>().app;
}

function link(action: Action, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString().replace(/\+/g, "%20");
  return `${cuewakeScheme()}://${action}${query ? `?${query}` : ""}`;
}

/** Hands the request to Cuewake, which saves or changes it the same way as its notch. */
export async function sendToCuewake(action: Action, text?: string, params: Record<string, string> = {}, hud?: string) {
  // Close Raycast first so Cuewake sees the app you were using.
  await closeMainWindow({ clearRootSearch: true });
  try {
    await open(link(action, text ? { text, ...params } : params));
    if (hud) await showHUD(hud);
  } catch {
    // Without the app there is nothing to receive the cue: show where to get it.
    await showHUD("Cuewake isn't installed. Opening cuewake.app");
    await open(GET_CUEWAKE_URL);
  }
}
