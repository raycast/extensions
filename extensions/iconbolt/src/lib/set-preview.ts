import { environment } from "@raycast/api";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getSVG } from "./api";
import { type IconSet, previewImage } from "./icons";

const folder = join(environment.supportPath, "set-previews");

/** Where a set's preview is kept. It is another file once the set or the image's frame has changed. */
export const previewPath = (set: IconSet) =>
  join(
    folder,
    `${createHash("sha256")
      .update(previewImage([]) + JSON.stringify(set))
      .digest("hex")}.svg`,
  );

/** Draws a set's preview, unless that was done before, and returns its path. */
export async function loadPreview(set: IconSet) {
  const path = previewPath(set);
  if (!existsSync(path)) {
    const svgs = await Promise.all(set.preview.map((slug) => getSVG({ name: slug, slug, set: set.slug })));
    await mkdir(folder, { recursive: true });
    // Moved into place once complete, as a file at the path is taken to be whole.
    const draft = `${path}.${randomUUID()}`;
    try {
      await writeFile(draft, previewImage(svgs));
      await rename(draft, path);
    } catch (error) {
      await rm(draft, { force: true });
      throw error;
    }
  }
  return path;
}
