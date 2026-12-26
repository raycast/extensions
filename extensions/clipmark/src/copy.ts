import { Clipboard, getPreferenceValues, showHUD } from "@raycast/api";
import { capture } from "./adapters";
import { Format, formatLinks } from "./format";
import { errorMessage, LinkingError } from "./link";

export async function copy(format: Format) {
  let confirmation: string;
  try {
    const settings = getPreferenceValues<Preferences>();
    const links = await capture(settings.relativeBase, format);
    if (!links.length) throw new LinkingError("Select an item and try again.");
    const text = formatLinks(links, format, settings);
    await Clipboard.copy(text).catch(() => {
      throw new LinkingError("Could not write to the clipboard. Please try again.");
    });
    const label = format === "markdown" ? "Markdown link" : "link";
    const target = links[0].kind === "selection" ? " for selection" : links[0].kind === "page" ? " for page" : "";
    confirmation = links.length === 1 ? `Copied ${label}${target}` : `Copied ${links.length} ${label}s`;
  } catch (error) {
    return showHUD(errorMessage(error));
  }
  // The clipboard already contains the result if the confirmation fails.
  await showHUD(confirmation).catch(() => undefined);
}
