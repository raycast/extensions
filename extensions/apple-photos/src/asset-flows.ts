import {
  type Application,
  Clipboard,
  Icon,
  Toast,
  closeMainWindow,
  confirmAlert,
  getApplications,
  getDefaultApplication,
  getPreferenceValues,
  open,
  showHUD,
  showInFinder,
} from "@raycast/api";
import { homedir } from "os";
import { basename, join } from "path";

import { exportDesktopPicture, exportForClipboard, exportForOpening, exportToFolder } from "./api/export";
import { type Asset, assetKind, counted } from "./api/model";
import { revealInPhotos, setFavorite } from "./api/photos-app";
import { setDesktopPicture } from "./api/system";
import { recordFavorite } from "./edits";
import { runWithToast, showActionFailure } from "./failure";
import { FIRST_READ, assetText } from "./live-text";

/** When an export's toast says it is still running, and why. */
const SLOW_EXPORT_MS = 8000;

/** When Copy Text's toast says the read is still running: most take a fraction of a second. */
const SLOW_READ_MS = 5000;

/** After `after` ms, the toast says `message`, why it still runs. Returns what stops it. */
function sayWhenSlow(toast: Toast, message: string, after: number): () => void {
  const timer = setTimeout(() => (toast.message = message), after);
  return () => clearTimeout(timer);
}

/**
 * After a while, the toast says the export still runs: Photos renders an edited video before
 * writing it, minutes for a long one, with no progress to show. Returns what stops it.
 */
const sayWhenExportSlow = (toast: Toast, asset: Asset) =>
  sayWhenSlow(
    toast,
    asset.kind === "video" ? "Photos is still exporting: a long video takes minutes" : "Photos is still exporting",
    SLOW_EXPORT_MS,
  );

/** Copy and Paste share the clipboard: one at a time, so two exports never race to fill it. */
const CLIPBOARD = "clipboard";

/** Exports the item from Photos with its current edits, then hands the file to `use` once the toast is gone. */
const viaClipboard = (asset: Asset, failure: string, use: (file: string) => Promise<void>) =>
  runWithToast({ progress: "Exporting from Photos…", failure, key: CLIPBOARD }, async (toast) => {
    const file = await exportForClipboard(asset).finally(sayWhenExportSlow(toast, asset));
    await toast.hide();
    await use(file);
  });

/** Copies the item, exported from Photos with its current edits, to the clipboard. */
export const copyItem = (asset: Asset) =>
  viaClipboard(asset, "Couldn't copy the item", async (file) => {
    await Clipboard.copy({ file });
    await showHUD("Copied to Clipboard");
  });

/** Copies the text in the photo, read on the Mac as Live Text reads it; a toast says when it has none. */
export const copyText = (asset: Asset) =>
  runWithToast(
    // The clipboard's key: a copy started meanwhile would otherwise be overwritten by this text.
    { progress: "Reading the text…", failure: "Couldn't read the text", key: CLIPBOARD },
    async (toast) => {
      const text = await assetText(asset, { exporting: true }).finally(
        sayWhenSlow(toast, `Still reading: ${FIRST_READ}`, SLOW_READ_MS),
      );
      if (!text) {
        const message = `Live Text found no text in this ${assetKind(asset).toLowerCase()}`;
        return { style: Toast.Style.Failure, title: "No text found", message };
      }
      await toast.hide();
      await Clipboard.copy(text);
      await showHUD("Copied Text");
    },
  );

/** Pastes the item into the app that was in front before Raycast. */
export const pasteItem = (asset: Asset) =>
  viaClipboard(asset, "Couldn't paste the item", async (file) => {
    await closeMainWindow();
    await Clipboard.paste({ file });
  });

/** Shows the item in Photos, brought to the front; a failure says what to do about it. */
export const openInPhotos = (asset: Pick<Asset, "id">) =>
  revealInPhotos(asset.id).catch((error) => showActionFailure(error, "Couldn't open Photos"));

/** Adds the item to Favorites or removes it, then every view of it shows the change. */
export function toggleFavorite(asset: Asset) {
  const favorite = !asset.favorite;
  return runWithToast(
    {
      progress: favorite ? "Adding to Favorites…" : "Removing from Favorites…",
      failure: "Couldn't change Favorites",
      key: `favorite ${asset.uuid}`,
    },
    async () => {
      await setFavorite(asset.id, favorite);
      recordFavorite(asset.uuid, favorite);
      return { title: favorite ? "Added to Favorites" : "Removed from Favorites" };
    },
  );
}

/** The Export Folder preference, Downloads when none is chosen. */
const exportFolder = () => getPreferenceValues<Preferences>().exportFolder || join(homedir(), "Downloads");

/** Exports the item into the export folder, with its edits or as its unmodified original. */
export function exportItem(asset: Asset, originals: boolean) {
  const destination = exportFolder();
  // One export of an item at a time: a second ⌘⇧E on a long video says it's running rather than writing a "name 2".
  const flow = { progress: "Exporting from Photos…", failure: "Couldn't export the item", key: `export ${asset.uuid}` };
  return runWithToast(flow, async (toast) => {
    const [file, ...more] = await exportToFolder(asset, destination, originals).finally(
      sayWhenExportSlow(toast, asset),
    );
    return {
      title: `Exported to ${basename(destination)}`,
      message: more.length > 0 ? counted(more.length + 1, "file") : basename(file),
      primaryAction: { title: "Show in Finder", onAction: () => void showInFinder(file) },
      secondaryAction: { title: "Open", onAction: () => void open(file) },
    };
  });
}

/** The item exported for another app, and the apps that open it, its default app first. */
export async function openWithApps(asset: Asset): Promise<{ file: string; apps: Application[] }> {
  const file = await exportForOpening(asset);
  const [apps, preferred] = await Promise.all([
    getApplications(file),
    getDefaultApplication(file).catch(() => undefined),
  ]);
  const first = (app: Application) => (app.path === preferred?.path ? 0 : 1);
  return { file, apps: apps.sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name)) };
}

/** Makes the photo, with its edits, the desktop picture of every screen, once the user agrees. */
export async function setAsDesktopPicture(asset: Asset) {
  const confirmed = await confirmAlert({
    title: "Set as Desktop Picture?",
    message: "The photo, with your edits, replaces the desktop picture of every screen, in the Space each one shows.",
    icon: Icon.Desktop,
    primaryAction: { title: "Set Desktop Picture" },
  });
  if (!confirmed) return;
  await runWithToast(
    { progress: "Exporting from Photos…", failure: "Couldn't set the desktop picture", key: "desktop" },
    async () => {
      const screens = await setDesktopPicture(await exportDesktopPicture(asset));
      return { title: "Desktop Picture Set", message: screens > 1 ? `On ${counted(screens, "screen")}` : undefined };
    },
  );
}
