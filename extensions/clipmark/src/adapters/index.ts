import { getFrontmostApplication, getPreferenceValues, showHUD } from "@raycast/api";
import type { Format } from "../format";
import { Link, LinkingError } from "../link";
import { appStoreLinks, chatApps, chatLinks, tickTickApps, tickTickLinks } from "./app-links";
import { browserLinks, browsers } from "./browser";
import { documentApps, documentLinks } from "./document";
import { finderLinks } from "./finder";
import { mailLinks } from "./mail";
import { musicApps, musicLinks } from "./music";
import { obsidianLinks } from "./obsidian";
import { calendarLinks, notesLinks } from "./organizer";
import { photoLinks } from "./photos";
import { vscodeApps, vscodeLinks } from "./vscode";
import { zoteroLinks } from "./zotero";

export async function capture(base?: string, format?: Format): Promise<Link[]> {
  const { bundleId, name } = await getFrontmostApplication();
  if (bundleId === "com.apple.finder") return finderLinks(base);
  if (bundleId === "com.apple.mail") return mailLinks(format !== "raw");
  if (bundleId === "com.apple.Photos") return photoLinks(format !== "raw");
  if (bundleId === "com.apple.Notes") return notesLinks(format !== "raw");
  if (bundleId === "com.apple.iCal") {
    if (format) await showHUD("Reading Calendar selection…");
    return calendarLinks(format !== "raw");
  }
  if (bundleId === "com.apple.AppStore") return appStoreLinks();
  if (bundleId === "md.obsidian") return obsidianLinks();
  if (bundleId === "org.zotero.zotero") return zoteroLinks();
  if (bundleId && musicApps.has(bundleId))
    return musicLinks(bundleId, getPreferenceValues<Preferences>().appleMusicCatalog);
  if (bundleId && vscodeApps.has(bundleId)) return vscodeLinks(bundleId, format === undefined);
  if (bundleId && chatApps.has(bundleId)) return chatLinks(bundleId, name);
  if (bundleId && tickTickApps.has(bundleId))
    return tickTickLinks(bundleId, getPreferenceValues<Preferences>().tickTickLinkFormat);
  if (bundleId && documentApps.has(bundleId)) return documentLinks(bundleId, name, base);
  const browser = bundleId && browsers.get(bundleId);
  if (browser) return browserLinks(bundleId, browser);
  throw new LinkingError(`Clipmark does not support ${name} yet.`);
}
