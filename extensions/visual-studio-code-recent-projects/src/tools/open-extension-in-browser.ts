import { open } from "@raycast/api";
import { getValidatedExtensionID } from "../lib/gallery";
import { getExtensionsGalleryItemUrl } from "../lib/vscode";

type Input = {
  /** Exact publisher.extension ID, supplied by the user or returned by list-installed-extensions or search-marketplace. */
  extensionID: string;
};

export default async function openExtensionInBrowser({ extensionID }: Input) {
  const id = getValidatedExtensionID(extensionID);
  const url = getExtensionsGalleryItemUrl(id);
  if (!["https:", "http:"].includes(new URL(url).protocol)) {
    throw new Error("The selected editor has an invalid marketplace URL.");
  }

  await open(url);
  return { opened: true, id, url };
}
