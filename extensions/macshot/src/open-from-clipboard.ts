import { showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { closeAfterOpening, openFilesInMacShot } from "./actions";
import { readClipboardFiles } from "./pasteboard";
import { isSupportedFile } from "./utils";

const imageDirectory = join(tmpdir(), "raycast-macshot-clipboard");
const maximumImageAge = 60 * 60 * 1000;

export default async function Command() {
  try {
    await mkdir(imageDirectory, { recursive: true, mode: 0o700 });
    await removeOldImages();

    const files = await readClipboardFiles(join(imageDirectory, `Clipboard ${randomUUID()}.png`));
    const supported = files.filter(isSupportedFile);
    if (supported.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: files.length > 0 ? "Unsupported file type" : "No image on clipboard",
        message: files.length > 0 ? files.map((file) => basename(file)).join(", ") : "Copy an image, then try again",
      });
      return;
    }

    if (await openFilesInMacShot(supported)) {
      await closeAfterOpening(files.length - supported.length);
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open from clipboard",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Clipboard images can be private, so don't let them pile up. macshot may still be loading recent ones. */
async function removeOldImages() {
  for (const name of await readdir(imageDirectory)) {
    const path = join(imageDirectory, name);
    try {
      if (Date.now() - (await stat(path)).mtimeMs > maximumImageAge) {
        await rm(path, { force: true });
      }
    } catch {
      // Another run may have deleted it already. A failed cleanup shouldn't stop the command.
    }
  }
}
