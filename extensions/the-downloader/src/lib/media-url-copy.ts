import { Clipboard } from "@raycast/api";

/**
 * Put Copy Media URL's URLs on the clipboard, one per line, concealed: a media URL carries a signature and often the
 * address of the computer that asked, so it is kept out of Raycast's Clipboard History. Not in `media-url.ts`, which
 * the worker's code reaches and which must not import Raycast.
 */
export async function copyMediaUrls(urls: readonly string[]): Promise<void> {
  await Clipboard.copy(urls.join("\n"), { concealed: true });
}
