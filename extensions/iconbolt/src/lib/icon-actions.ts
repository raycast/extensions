import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, parse } from "node:path";
import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  open,
  showHUD,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getFile, getIconDetails, getSVG } from "./api";
import { attribution, fileName, formatName, type IconRef, withComment } from "./icons";

/** Shows a toast while `work` runs, and why it failed if it does. Tells whether it worked. */
async function withProgress(title: string, failure: string, work: (toast: Toast) => Promise<unknown>) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await work(toast);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: failure });
    return false;
  }
}

/** Copies what `getContent` returns and closes Raycast. */
const copy = (what: string, getContent: () => Promise<string | Clipboard.Content>) =>
  withProgress(`Copying ${what}`, `Could not copy the ${what}`, async (toast) => {
    await Clipboard.copy(await getContent());
    await toast.hide();
    await showHUD(`Copied ${what}`);
  });

/** The icon's SVG, with a comment about its license if the preferences ask for one. */
async function svgText(icon: IconRef) {
  if (!getPreferenceValues<Preferences>().licenseComment) return getSVG(icon);
  const [svg, { iconset }] = await Promise.all([getSVG(icon), getIconDetails(icon)]);
  return withComment(svg, attribution(icon, iconset));
}

/**
 * Writes a file for the clipboard, which only refers to it, so the file has to
 * stay. The system clears its temporary folder by itself.
 */
async function clipboardFile(name: string, data: string | Buffer) {
  const file = join(await mkdtemp(join(tmpdir(), "iconbolt-")), name);
  await writeFile(file, data);
  return { file };
}

export const copySVG = (icon: IconRef) => copy("SVG", () => svgText(icon));

export const copySVGFile = (icon: IconRef) =>
  copy("SVG file", async () => clipboardFile(fileName(icon, "svg"), await svgText(icon)));

export const copyPNG = (icon: IconRef) =>
  copy("PNG", async () => {
    const { download } = await getIconDetails(icon);
    const url = download.png[getPreferenceValues<Preferences>().pngSize];
    return clipboardFile(fileName(icon, "png"), await getFile(url));
  });

export const copyDataURI = (icon: IconRef) =>
  copy("data URI", async () => `data:image/svg+xml;base64,${Buffer.from(await svgText(icon)).toString("base64")}`);

/** Copies the credit many licenses ask for. */
export const copyAttribution = (icon: IconRef) =>
  copy("attribution", async () => attribution(icon, (await getIconDetails(icon)).iconset));

export const pasteSVG = (icon: IconRef) =>
  withProgress("Pasting SVG", "Could not paste the SVG", async (toast) => {
    const svg = await svgText(icon);
    await toast.hide();
    await closeMainWindow();
    await Clipboard.paste(svg);
  });

export const downloadSVG = (icon: IconRef) => download(icon, "svg", () => svgText(icon));

/** Downloads an icon in another format from a URL of its details. */
export const downloadFile = (icon: IconRef, format: string, url: string) => download(icon, format, () => getFile(url));

const download = (icon: IconRef, format: string, getData: () => Promise<string | Buffer>) =>
  withProgress(`Downloading ${formatName(format)}`, `Could not download the ${formatName(format)}`, async (toast) => {
    const file = await saveFile(fileName(icon, format), await getData());
    toast.style = Toast.Style.Success;
    toast.title = `Downloaded ${parse(file).base}`;
    toast.primaryAction = {
      title: process.platform === "win32" ? "Show in File Explorer" : "Show in Finder",
      onAction: () => showInFinder(file),
    };
    toast.secondaryAction = { title: "Open File", onAction: () => open(file) };
  });

/** Writes to the download folder; an existing file is kept and the new one numbered. */
async function saveFile(name: string, data: string | Buffer) {
  const folder = (getPreferenceValues<Preferences>().downloadFolder || "~/Downloads").replace(/^~/, homedir());
  await mkdir(folder, { recursive: true });
  const { name: base, ext } = parse(name);
  for (let count = 1; ; count++) {
    const file = join(folder, count === 1 ? name : `${base} ${count}${ext}`);
    try {
      await writeFile(file, data, { flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}
