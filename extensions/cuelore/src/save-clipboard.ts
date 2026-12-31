import { Clipboard, showToast, Toast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isUrl, save } from "./api";
import { saving } from "./notify";

/** The clipboard as it is: a copied image or file is uploaded, a link (or text with one) is saved. */
export default async function Command() {
  const { text, file } = await Clipboard.read();
  let path = file ? toPath(file) : undefined;
  let temporary: string | undefined;

  if (!path && !text?.match(/https?:\/\//)) {
    temporary = await clipboardImage();
    path = temporary ? join(temporary, "clipboard.png") : undefined;
  }

  if (!path && !text?.match(/https?:\/\//)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to save",
      message: "Copy a link or an image first.",
    });
    return;
  }

  try {
    await saving(() => (path ? save({ file: path }) : save({ url: isUrl(text) ? text.trim() : text })));
  } finally {
    if (temporary) await rm(temporary, { recursive: true, force: true });
  }
}

function toPath(file: string): string {
  return file.startsWith("file://") ? fileURLToPath(file) : file;
}

/** Image data on the clipboard (a screenshot, an image copied in a browser) written to a temporary PNG. */
async function clipboardImage(): Promise<string | undefined> {
  const folder = await mkdtemp(join(tmpdir(), "cuelore-"));
  const target = join(folder, "clipboard.png");
  try {
    await runAppleScript(
      `set png to the clipboard as «class PNGf»
set out to open for access POSIX file "${target}" with write permission
try
  set eof out to 0
  write png to out
end try
close access out`,
    );
    if ((await stat(target)).size > 0) return folder;
  } catch {
    // No image data on the clipboard.
  }
  await rm(folder, { recursive: true, force: true });
  return undefined;
}
