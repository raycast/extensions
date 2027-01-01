import { uploadImage } from "./lib/cloudinary";
import type { Asset } from "./types/asset";

import ViewResource from "./components/ViewResource";
import { runAppleScript, showFailureToast, usePromise } from "@raycast/utils";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

// Raycast 2's Clipboard.read() omits image data and can return an older entry, so read the clipboard directly.
// Returns the path of a copied file, or saves copied image data to the given path and returns that.
const GET_CLIPBOARD_IMAGE = `
ObjC.import("AppKit");
function run([path]) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  const url = $.NSURL.URLFromPasteboard(pasteboard);
  if (!url.isNil() && url.isFileURL) return url.path.js;
  const image = $.NSBitmapImageRep.imageRepWithPasteboard(pasteboard);
  if (image.isNil()) return "";
  const png = image.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  if (!png.writeToFileAtomically(path, true)) throw new Error("Could not save clipboard image.");
  return path;
}`;

export default function main() {
  const { isLoading, data: asset } = usePromise(
    async () => {
      const directory = await mkdtemp(join(tmpdir(), "cloudinary-"));
      try {
        const filePath = await runAppleScript(GET_CLIPBOARD_IMAGE, [join(directory, "clipboard.png")], {
          language: "JavaScript",
        });

        if (!filePath) {
          throw new Error("Missing image data.");
        }

        const resource = await uploadImage(filePath);
        return resource as Asset;
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    [],
    {
      onError(error) {
        const message =
          typeof error.message === "string" ? error.message : "Failed to upload clipboard data to Cloudinary";
        showFailureToast(message, { title: "Error" });
      },
    },
  );

  return <ViewResource resource={asset} isLoading={isLoading} />;
}
