import { closeMainWindow, open, showHUD } from "@raycast/api";

type Action = "leave" | "library" | "search" | "done" | "later" | "show";

/** Where people without the app get it; the ref shows which sales came from Raycast. */
export const GET_CUEWAKE_URL = "https://cuewake.app/?ref=raycast";

/** The released app's URL scheme. A local build can point this at "cuewake-sandbox" to test against the Sandbox app. */
export function cuewakeScheme(): string {
  return "cuewake";
}

function link(action: Action, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString().replace(/\+/g, "%20");
  return `${cuewakeScheme()}://${action}${query ? `?${query}` : ""}`;
}

/** Hands the request to Cuewake, which saves or changes it the same way as its notch. Returns false when Cuewake couldn't be reached. */
export async function sendToCuewake(
  action: Action,
  text?: string,
  params: Record<string, string> = {},
  hud?: string,
): Promise<boolean> {
  // Close Raycast first so Cuewake sees the app you were using.
  await closeMainWindow({ clearRootSearch: true });
  try {
    await open(link(action, text ? { text, ...params } : params));
    if (hud) await showHUD(hud);
    return true;
  } catch {
    // Without the app there is nothing to receive the cue: show where to get it.
    await showHUD("Cuewake isn't installed. Opening cuewake.app");
    await open(GET_CUEWAKE_URL);
    return false;
  }
}
