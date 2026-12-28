import { getPreferenceValues } from "@raycast/api";
import { basename, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { Link, LinkingError } from "../link";
import { activeDocument, scriptedDocuments } from "./active-document";
import { readWindow } from "./accessibility";
import { fileLink } from "./file";
import { localOfficeFile, officeUrl } from "./office";

export const documentApps = new Set([
  ...scriptedDocuments,
  "com.apple.TextEdit",
  "com.apple.iWork.Pages",
  "com.apple.iWork.Numbers",
  "com.apple.iWork.Keynote",
]);

// Read the invoking app's document URL without opening the file or switching windows.
function windowDocument(bundleId: string) {
  return readWindow<string>(bundleId, 'return text(window, "AXDocument") || null;');
}

function localPath(location: string | null) {
  if (location && isAbsolute(location)) return location;
  if (location && URL.canParse(location)) {
    const url = new URL(location);
    if (url.protocol === "file:" && !url.hostname) return fileURLToPath(url);
  }
}

export async function documentLinks(bundleId: string, app: string, base?: string): Promise<Link[]> {
  const direct = await activeDocument(bundleId);
  const location = direct || (await windowDocument(bundleId));
  const path = localPath(location);
  if (path) return [fileLink(path, app, base)];
  if (location && URL.canParse(location)) {
    const url = new URL(location);
    if (bundleId.startsWith("com.microsoft.") && url.protocol === "https:" && !url.username && !url.password) {
      const windowPath = direct
        ? await windowDocument(bundleId)
            .then(localPath)
            .catch(() => undefined)
        : undefined;
      const local = await localOfficeFile(url, windowPath, getPreferenceValues<Preferences>()).catch(() => undefined);
      const webUrl = officeUrl(location)?.href;
      if (local) return [{ ...fileLink(local, app, base), webUrl }];
      if (!webUrl) throw new LinkingError("Office did not provide a direct document URL. Open the file locally first.");
      let title = basename(url.pathname) || url.hostname;
      try {
        title = decodeURIComponent(title);
      } catch {
        // Office can return a literal percent sign in a filename. Keep the original label.
      }
      return [{ kind: "page", app, url: webUrl, webUrl, domain: url.hostname, title, source: title }];
    }
  }
  if (bundleId === "com.apple.QuickTimePlayerX") {
    throw new LinkingError("Open a saved movie or audio file in QuickTime Player first.");
  }
  throw new LinkingError(
    `Could not locate the active file in ${app}. Check that it is saved and its window is active.`,
  );
}
