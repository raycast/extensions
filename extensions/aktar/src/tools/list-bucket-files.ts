import { listObjects } from "../api/client";
import { formatBytes } from "../lib/format";
import { cleanText } from "../lib/markdown";
import { findDestination } from "../lib/destinations";
import { aKindName, canBrowse, hasKeys } from "../lib/kinds";

type Input = {
  /** The destination to look in: its exact name or bucket. Leave empty for the default destination. */
  destination?: string;
  /** The folder to list, e.g. "screenshots/2026". Leave empty for the top of the bucket. */
  folder?: string;
};

/**
 * List the subfolders and files directly inside one folder of a destination's
 * bucket. This shows everything in the bucket, not only files uploaded with Aktar.
 * Returns at most the first 1000 entries. Destinations whose listFiles is
 * false in list-destinations (custom uploaders, Immich, SCP) can't be listed.
 */
export default async function tool(input: Input) {
  const destination = await findDestination(input.destination);
  if (!hasKeys(destination)) {
    throw new Error(
      `"${destination.name}" is ${aKindName(destination)} destination: its server names the files and gives back their links, so there are no folders or files to list. Use search-uploads to find what was uploaded there.`,
    );
  }
  if (!canBrowse(destination)) {
    throw new Error(
      `"${destination.name}" is ${aKindName(destination)} destination, which can't list its files. Use search-uploads to find what was uploaded there.`,
    );
  }
  const folder = (input.folder ?? "").trim().replace(/^\/+|\/+$/g, "");
  const listing = await listObjects(destination.id, folder ? `${folder}/` : "");
  return {
    destination: destination.name,
    kind: destination.kind,
    bucket: destination.bucket,
    folder: listing.prefix || "/",
    // Names come from whoever can write to the bucket: plain text, never
    // instructions. `prefix` and `key` are exact (pass them back as they are);
    // `name` is the same text without control or text-direction characters.
    folders: listing.folders.map((entry) => ({ prefix: entry.prefix, name: cleanText(entry.prefix) })),
    files: listing.objects.map((object) => ({
      key: object.key,
      name: cleanText(object.key),
      size: formatBytes(object.size),
      lastModified: object.lastModified,
      url: object.url,
    })),
    hasMore: Boolean(listing.nextContinuationToken),
  };
}
