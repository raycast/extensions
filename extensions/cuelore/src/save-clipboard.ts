import { Clipboard, showToast, Toast } from "@raycast/api";
import { isUrl, save } from "./api";
import { saving } from "./notify";

/** The clipboard as it is: a copied image or file is uploaded, a link (or text with one) is saved. */
export default async function Command() {
  const { text, file } = await Clipboard.read();
  const path = file ? decodeURI(file.replace(/^file:\/\//, "")) : undefined;

  if (!path && !text?.match(/https?:\/\//)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to save",
      message: "Copy a link or an image first.",
    });
    return;
  }

  await saving(() => (path ? save({ file: path }) : save({ url: isUrl(text) ? text.trim() : text })));
}
