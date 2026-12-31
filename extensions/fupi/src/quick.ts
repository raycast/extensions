import { Clipboard, open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { APP_URL, createLink, CreateLinkInput, FupiError } from "./api";

/**
 * True when Fupi refused a new link until a person passes its human check
 * (Cloudflare Turnstile), which Raycast cannot show. Signed-in free accounts
 * normally make links from Raycast directly; this is the fallback for when
 * Fupi asks anyway. Older Fupi servers said plan_required here, which on a
 * create with no custom ending can only mean the same thing.
 */
export function needsWebApp(e: unknown, input: CreateLinkInput): boolean {
  if (!(e instanceof FupiError)) return false;
  return (
    e.code === "human_check_required" ||
    (e.code === "plan_required" && !input.key)
  );
}

/**
 * Finishes a link in the Fupi web app: copies the address and opens
 * the app with it filled in (?url=), so the person only presses Create.
 */
export async function handOff(url: string): Promise<void> {
  await Clipboard.copy(url);
  await open(`${APP_URL}/?url=${encodeURIComponent(url)}`);
  await showHUD("Finish in Fupi: it asked for a quick human check");
}

/** Shortens one address and copies the short link, for the no-view commands. */
export async function shortenAndCopy(url: string | undefined, missing: string) {
  if (!url) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to shorten",
      message: missing,
    });
    return;
  }

  await showToast({ style: Toast.Style.Animated, title: "Shortening..." });
  try {
    const link = await createLink({ url });
    await Clipboard.copy(link.short_url);
    await showHUD(`Copied ${link.short_url}`);
  } catch (e) {
    if (needsWebApp(e, { url })) return handOff(url);
    await showFailureToast(e, { title: "Could not shorten the link" });
  }
}
